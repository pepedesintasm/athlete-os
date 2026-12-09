"""Account-scoped review workflow. Model output can propose, never self-approve."""
import copy
import datetime as dt
import json
import secrets
import time
from weekly_planner import MADRID, decode
from sports_exchange import digest, review, validate

class Conflict(ValueError): pass

def init(db):
    db.executescript('''
    CREATE TABLE IF NOT EXISTS training_review_snapshots (
      owner TEXT NOT NULL REFERENCES accounts(email) ON DELETE CASCADE,
      snapshot_hash TEXT NOT NULL, snapshot_json TEXT NOT NULL,
      PRIMARY KEY(owner,snapshot_hash));
    CREATE TABLE IF NOT EXISTS training_reviews (
      owner TEXT NOT NULL REFERENCES accounts(email) ON DELETE CASCADE,
      id TEXT NOT NULL, proposal_key TEXT NOT NULL, record_json TEXT NOT NULL,
      PRIMARY KEY(owner,id), UNIQUE(owner,proposal_key));
    ''')

def state(db,owner):
    row=db.execute('SELECT state_json,revision FROM app_state WHERE email=?',(owner,)).fetchone()
    return (json.loads(row[0]),row[1]) if row else ({},0)

def snapshot(db,owner,base,today=None):
    today=today or dt.datetime.now(MADRID).date()
    current,revision=state(db,owner)
    overrides=decode(current,'athleteTrainingOverridesV1',{})
    activities=decode(current,'athleteLocalActivitiesV1',[])
    plans=copy.deepcopy(base['plans'])
    # Match the existing long-ride selection before applying manual days.
    pref=str(decode(current,'athleteTrainingLongRideDayV1',0))
    keys=sorted(plans)
    if base.get('mode')!='taper' and len(keys)==7:
        ride=next((copy.deepcopy(p) for p in plans.values() if p['title'].startswith('Bici larga')),None)
        rest={'title':'Descanso','sports':[],'type':'rest','duration':'Libre','purpose':'Recuperación.','tags':[],'groups':[]}
        for i in (5,6):
            p=copy.deepcopy(ride if ride and ((pref=='6' and i==5) or (pref=='0' and i==6)) else rest)
            p.update(key=keys[i],day=['Sábado','Domingo'][i-5]);plans[keys[i]]=p
    for key,p in overrides.items():
        if key in plans: plans[key]={**plans[key],**p,'key':key}
    # Keep only supported plan fields; no unrelated account data or credentials.
    fields='key day title sports type duration purpose tags groups'.split()
    plans={k:{field:p.get(field,[] if field in ('groups','tags','sports') else '') for field in fields} for k,p in plans.items()}
    protected=sorted({str(a.get('date',''))[:10] for a in activities if isinstance(a,dict) and str(a.get('date',''))[:10] in plans})
    result={'schema_version':'1.0','athlete_id':digest(owner)[:24],'as_of':today.isoformat(),'timezone':'Europe/Madrid','week':base['week'],'capture_layer':'saved_base_plus_overrides_before_daily_adaptation','server_revision':revision,'manual_override_dates':[k for k in overrides if k in plans],'protected_dates':protected,'plans':plans,'export_id':secrets.token_hex(12),'limitations':['El plan exportado es la base guardada con cambios manuales; la vista diaria puede reducir dosis según carga y sensaciones. Los días realizados o manuales quedan protegidos. No es validación fisiológica.']}
    h=digest(result)
    db.execute('INSERT INTO training_review_snapshots VALUES (?,?,?)',(owner,h,json.dumps(result)))
    return {'snapshot':result,'base_snapshot_sha256':h}

def get_record(db,owner,id):
    row=db.execute('SELECT record_json FROM training_reviews WHERE owner=? AND id=?',(owner,id)).fetchone()
    if not row:raise ValueError('Propuesta no encontrada en tu cuenta.')
    return json.loads(row[0])

def save_record(db,owner,r):
    db.execute('UPDATE training_reviews SET record_json=? WHERE owner=? AND id=?',(json.dumps(r),owner,r['id']))

def list_reviews(db,owner):
    rows=db.execute('SELECT record_json FROM training_reviews WHERE owner=?',(owner,)).fetchall()
    return sorted([json.loads(r[0]) for r in rows],key=lambda r:r['created_at'],reverse=True)[:30]

def stage(db,owner,proposal,today=None):
    if not isinstance(proposal,dict):raise ValueError('La propuesta debe ser un objeto JSON.')
    h=proposal.get('base_snapshot_sha256')
    if not isinstance(h,str):raise ValueError('Falta el hash del contexto exportado.')
    row=db.execute('SELECT snapshot_json FROM training_review_snapshots WHERE owner=? AND snapshot_hash=?',(owner,h)).fetchone()
    if not row:raise Conflict('Exporta el contexto desde esta cuenta y usa su hash en la propuesta.')
    base=json.loads(row[0]);current,revision=state(db,owner)
    if revision!=base['server_revision']:raise Conflict('Tus datos cambiaron. Exporta un contexto nuevo antes de revisar.')
    try:report=review(proposal,base,today)
    except (TypeError,KeyError) as e:raise ValueError('Formato de propuesta no válido.') from e
    old=db.execute('SELECT record_json FROM training_reviews WHERE owner=? AND proposal_key=?',(owner,proposal['proposal_id'])).fetchone()
    if old:
        existing=json.loads(old[0])
        if existing['proposal']!=proposal:raise Conflict('Identificador ya usado con otro contenido. Usa uno nuevo.')
        return existing
    r={'id':secrets.token_hex(16),'proposal':proposal,'report':report,'base_revision':revision,'status':'pending','created_at':int(time.time()),'previous_overrides':None,'applied_revision':None}
    db.execute('INSERT INTO training_reviews VALUES (?,?,?,?)',(owner,r['id'],proposal['proposal_id'],json.dumps(r)))
    return r

def transition(db,owner,id,action,approval=None,today=None):
    r=get_record(db,owner,id)
    if action=='reject':
        if r['status']!='pending':raise Conflict('Esta propuesta ya no está pendiente.')
        r['status']='rejected';save_record(db,owner,r);return r
    current,revision=state(db,owner)
    if action=='approve':
        if r['status']=='applied':return r  # safe retry after lost HTTP response
        if r['status']!='pending':raise Conflict('Esta propuesta ya no está pendiente.')
        if not isinstance(approval,str) or approval!=r['report']['approval_sha256']:raise ValueError('Debes aprobar la versión exacta revisada.')
        if revision!=r['base_revision']:raise Conflict('Hay datos nuevos o cambios en otro dispositivo. Vuelve a exportar y revisar.')
        base=json.loads(db.execute('SELECT snapshot_json FROM training_review_snapshots WHERE owner=? AND snapshot_hash=?',(owner,r['proposal']['base_snapshot_sha256'])).fetchone()[0])
        validate(r['proposal'],base,today)
        overrides=decode(current,'athleteTrainingOverridesV1',{})
        r['previous_overrides']={c['date']:copy.deepcopy(overrides.get(c['date'])) for c in r['proposal']['changes']}
        for c in r['proposal']['changes']:
            overrides[c['date']]={**c['plan'],'reason':'Revisión deportiva aprobada: '+c['reason'],'sports_review_id':id}
        if r['proposal']['changes']:current['athleteTrainingOverridesV1']=json.dumps(overrides,ensure_ascii=False)
        r['status']='applied'
    elif action=='undo':
        if r['status']=='undone':return r
        if r['status']!='applied' or revision!=r['applied_revision']:raise Conflict('Hay cambios posteriores. No se deshace automáticamente para no sobrescribirlos.')
        now=today or dt.datetime.now(MADRID).date()
        if any(dt.date.fromisoformat(k)<now for k in r['previous_overrides']):raise Conflict('No se puede reescribir un día pasado.')
        overrides=decode(current,'athleteTrainingOverridesV1',{})
        for key,p in r['previous_overrides'].items():
            if p is None:overrides.pop(key,None)
            else:overrides[key]=p
        if r['previous_overrides']:current['athleteTrainingOverridesV1']=json.dumps(overrides,ensure_ascii=False)
        r['status']='undone'
    else:raise ValueError('Acción no admitida.')
    serialized=json.dumps(current,ensure_ascii=False)
    if len(serialized.encode())>20*1024*1024:raise ValueError('El plan supera el espacio disponible.')
    revision+=1
    db.execute('INSERT INTO app_state VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET state_json=excluded.state_json,updated_at=excluded.updated_at,revision=excluded.revision',(owner,serialized,int(time.time()),revision))
    r['applied_revision']=revision;r['updated_at']=int(time.time());save_record(db,owner,r)
    return r
