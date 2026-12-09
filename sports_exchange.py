"""Offline review/apply-to-copy only. Never opens a network or application database."""
import argparse
import copy
import datetime as dt
import difflib
import hashlib
import json
from pathlib import Path
from zoneinfo import ZoneInfo

SPORTS = {'Run', 'Ride', 'Weight Training', 'Workout', 'Walk', 'Hike', 'Alpine Ski', 'Snowboard'}

def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()

def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result: raise ValueError('Clave JSON repetida: '+key)
        result[key] = value
    return result

def load(path):
    raw = Path(path).read_bytes()
    if len(raw) > 250_000: raise ValueError('Archivo demasiado grande (250 KB máximo).')
    return json.loads(raw, object_pairs_hook=unique, parse_constant=lambda x: (_ for _ in ()).throw(ValueError('Número no finito')))

def exact(obj, keys):
    if not isinstance(obj, dict) or set(obj) != set(keys.split()): raise ValueError('Campos ausentes o inesperados: '+keys)

def text(value, maximum=2000):
    if not isinstance(value, str) or not value.strip() or len(value)>maximum or any(ord(c)<32 and c not in '\n\t' for c in value): raise ValueError('Texto vacío, inválido o demasiado largo.')

def date(value):
    if not isinstance(value,str): raise ValueError('Fecha debe ser texto ISO.')
    parsed=dt.date.fromisoformat(value)
    if parsed.isoformat()!=value: raise ValueError('Usar YYYY-MM-DD.')
    return parsed

def validate(proposal, current, today=None):
    today=today or dt.datetime.now(ZoneInfo('Europe/Madrid')).date()
    exact(proposal,'schema_version proposal_id athlete_id week base_snapshot_sha256 rationale recommendations changes')
    if proposal['schema_version']!='1.0': raise ValueError('Versión no compatible.')
    for key in ('proposal_id','athlete_id','rationale'): text(proposal[key])
    if proposal['athlete_id']!=current.get('athlete_id'): raise ValueError('Deportista distinto.')
    if proposal['base_snapshot_sha256']!=digest(current): raise ValueError('Base distinta: hay que revisar de nuevo.')
    week=date(proposal['week'])
    if week.weekday()!=0 or proposal['week']!=current.get('week'): raise ValueError('Semana no coincide o no empieza en lunes.')
    if today>week+dt.timedelta(days=6): raise ValueError('La semana ha caducado.')
    recs=proposal['recommendations'];changes=proposal['changes']
    if not isinstance(recs,list) or len(recs)>20: raise ValueError('Máximo 20 recomendaciones.')
    for rec in recs: text(rec)
    if not isinstance(changes,list) or len(changes)>7 or not (changes or recs): raise ValueError('Propuesta vacía o más de 7 cambios.')
    warnings=['Validación de formato, NO validación fisiológica. Revisar dosis, fatiga, lesiones y disponibilidad.']
    if current.get('server_revision') is None or current.get('manual_override_dates') is None:
        warnings.append('Snapshot de interfaz: revisión/overrides desconocidos. NO apto para aplicación remota.')
    seen=set()
    for change in changes:
        exact(change,'date reason plan');key=change['date'];d=date(key);text(change['reason'])
        if key in seen: raise ValueError('Fecha repetida.')
        seen.add(key)
        if not week<=d<=week+dt.timedelta(days=6) or d<today: raise ValueError('Fecha pasada o fuera de semana.')
        if key in current.get('protected_dates',[]) or key in (current.get('manual_override_dates') or []): raise ValueError('Día realizado o manual protegido.')
        if key not in current.get('plans',{}): raise ValueError('Día no existe en el snapshot.')
        p=change['plan'];exact(p,'key day title sports type duration purpose tags groups')
        if p['key']!=key or p['day']!=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'][d.weekday()]: raise ValueError('Fecha/día interno incoherente.')
        for field in ('title','duration','purpose'):text(p[field])
        sports=p['sports']
        if not isinstance(sports,list) or len(sports)>8 or any(s not in SPORTS for s in sports) or len(set(sports))!=len(sports): raise ValueError('Deportes inválidos.')
        expected='strength' if 'Weight Training' in sports else 'run' if 'Run' in sports else 'ride' if 'Ride' in sports else 'rest' if not sports else 'other'
        if p['type']!=expected: raise ValueError('Tipo/deportes incoherentes.')
        if not isinstance(p['tags'],list) or len(p['tags'])>10:raise ValueError('Tags inválidos.')
        for tag in p['tags']:text(tag,100)
        if not isinstance(p['groups'],list) or len(p['groups'])>8 or bool(p['groups'])!=bool(sports): raise ValueError('Bloques/deportes incoherentes.')
        for group in p['groups']:
            exact(group,'title items');text(group['title'],200)
            if not isinstance(group['items'],list) or not 1<=len(group['items'])<=20: raise ValueError('Bloque vacío o excesivo.')
            for item in group['items']:
                if not isinstance(item,list) or len(item)!=2: raise ValueError('Cada fila necesita [nombre,dosis].')
                for value in item:text(value,500)
    return warnings

def review(proposal,current,today=None):
    warnings=validate(proposal,current,today)
    diffs=[]
    for c in proposal['changes']:
        before=json.dumps(current['plans'][c['date']],ensure_ascii=False,indent=2).splitlines()
        after=json.dumps(c['plan'],ensure_ascii=False,indent=2).splitlines()
        diffs.append('\n'.join(difflib.unified_diff(before,after,fromfile=c['date']+' actual',tofile=c['date']+' propuesto')))
    return {'status':'pending_human_approval','approval_sha256':digest({'proposal':proposal,'base':current}), 'warnings':warnings,'rationale':proposal['rationale'],'recommendations':proposal['recommendations'],'changes':[{'date':c['date'],'reason':c['reason']} for c in proposal['changes']],'diff':diffs}

def apply_to_copy(proposal,current,approval,today=None):
    report=review(proposal,current,today)
    if approval!=report['approval_sha256']: raise ValueError('Falta aprobación del hash exacto revisado.')
    result=copy.deepcopy(current)
    for c in proposal['changes']:result['plans'][c['date']]=copy.deepcopy(c['plan'])
    # Audit retained in the output, original snapshot remains the rollback source.
    result['exchange_application']={'proposal_id':proposal['proposal_id'],'approval_sha256':approval,'base_snapshot_sha256':digest(current),'applied_at':dt.datetime.now(dt.timezone.utc).isoformat(),'target':'local_copy_only','recommendations':proposal['recommendations'],'previous_plans':{c['date']:current['plans'][c['date']] for c in proposal['changes']}}
    return result

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['hash','review','apply-copy'])
    parser.add_argument('--current',required=True);parser.add_argument('--proposal');parser.add_argument('--approve');parser.add_argument('--output')
    args=parser.parse_args()
    try:
        current=load(args.current)
        if args.action=='hash':print(digest(current));return
        if not args.proposal:raise ValueError('Falta --proposal.')
        proposal=load(args.proposal)
        if args.action=='review':print(json.dumps(review(proposal,current),ensure_ascii=False,indent=2));return
        if not args.output:raise ValueError('Falta --output (archivo nuevo).')
        result=apply_to_copy(proposal,current,args.approve)
        # Exclusive creation: never replace an existing plan/file.
        with open(args.output,'x',encoding='utf-8') as out:json.dump(result,out,ensure_ascii=False,indent=2)
        print('Copia local creada. No aplicada a ATHLETE OS.')
    except (ValueError,TypeError,KeyError,OSError) as exc:parser.exit(2,str(exc)+'\n')
if __name__=='__main__':main()
