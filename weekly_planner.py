"""Deterministic, conservative weekly drafts; no mutation of user overrides."""
import datetime as dt
import json
from zoneinfo import ZoneInfo

MADRID = ZoneInfo('Europe/Madrid')

def target_week(now=None):
    now = now or dt.datetime.now(MADRID)
    day = now.astimezone(MADRID).date()
    return day + dt.timedelta(days=1 if day.weekday()==6 else -day.weekday())

def decode(state, key, fallback):
    value = state.get(key, fallback)
    try:
        return json.loads(value) if isinstance(value, str) else value
    except (ValueError, TypeError):
        return fallback

def generate(state, monday, now=None):
    now = now or dt.datetime.now(MADRID)
    cutoff = min(monday, now.astimezone(MADRID).date()+dt.timedelta(days=1))
    rows = decode(state,'athleteLocalActivitiesV1',[])
    recent=[]; previous=[]; seen=set()
    for a in rows if isinstance(rows,list) else []:
        if not isinstance(a,dict): continue
        try: day=dt.date.fromisoformat(str(a.get('date',''))[:10])
        except ValueError: continue
        identity=str(a.get('strava_id') or a.get('id') or (a.get('date'),a.get('sport'),a.get('moving_s')))
        if identity in seen: continue
        seen.add(identity)
        if cutoff-dt.timedelta(days=28)<=day<cutoff: recent.append(a)
        elif cutoff-dt.timedelta(days=56)<=day<cutoff-dt.timedelta(days=28): previous.append(a)
    def minutes(a):
        try: return max(0,float(a.get('moving_s') or a.get('elapsed_s') or float(a.get('moving_min') or 0)*60)/60)
        except (ValueError,TypeError): return 0
    def load(rows):
        total=0
        for a in rows:
            try: hr=float(a.get('avg_hr') or 0); maximum=float(decode(state,'athleteHrMax',190) or 190)
            except (ValueError,TypeError): hr=0;maximum=190
            total+=minutes(a)*(min(1.35,max(.8,.55+hr/maximum)) if hr and maximum>0 else 1)
        return total
    recent_load,old_load=load(recent),load(previous)
    runs=[a for a in recent if a.get('sport')=='Run']
    mode='recovery' if old_load and recent_load>old_load*1.2 else 'build' if len(runs)<10 else 'progress'
    race=dt.date(2027,2,7);days_to_race=(race-monday).days
    if 0<=days_to_race<=7: mode='taper'
    easy=20 if mode in ('recovery','taper') else 25 if mode=='build' else 35
    reps=3 if mode in ('recovery','taper') else 4 if mode=='build' else 5
    sets=3 if mode!='progress' else 4
    def block(title,items):return {'title':title,'items':items}
    def session(title,sports,duration,groups,purpose):return {'title':title,'sports':sports,'type':'strength' if 'Weight Training' in sports else 'run' if 'Run' in sports else 'ride' if sports else 'rest','duration':duration,'groups':groups,'purpose':purpose,'tags':[]}
    torso=block('Pecho, hombro y tríceps',[['Press banca',f'{sets} × 6–10 · 2 min descanso'],['Press inclinado',f'{sets} × 8–12 · 90 s'],['Press militar','3 × 8–10 · 90 s'],['Extensión de tríceps','3 × 10–14 · 60–90 s']])
    leg=block('Pierna',[['Sentadilla o prensa',f'{sets} × 6–8 · 2 min'],['Peso muerto rumano','3 × 8 · 2 min'],['Split squat','2 × 8 por lado · 90 s'],['Gemelos y sóleo','3 × 12–15 · 60 s']])
    back=block('Espalda y bíceps',[['Jalón al pecho','4 × 8–10 · 90 s'],['Remo sentado','3 × 8–12 · 90 s'],['Remo con mancuerna','3 × 10 por lado · 90 s'],['Curl de bíceps','3 × 10–12 · 60 s']])
    easy_block=block('Rodaje Z2',[['Calentamiento','5 min suaves'],['Rodaje',f'{easy} min · conversación cómoda'],['Vuelta a la calma','5 min suaves']])
    quality=block('Series controladas',[['Calentamiento','10 min suaves'],['Repeticiones',f'{reps} × 2 min · RPE 7/10, sin sprintar'],['Recuperación','2 min de trote entre repeticiones'],['Vuelta a la calma','10 min suaves']])
    tempo=block('Tempo',[['Calentamiento','10 min suaves'],['Trabajo','2 × 6 min · RPE 6–7/10'],['Recuperación','3 min suaves entre bloques'],['Vuelta a la calma','10 min suaves']])
    if mode in ('build','recovery','taper'): tempo=block('Rodaje fácil · calidad aplazada',[['Duración','20–25 min cómodos'],['Por qué','Una sola sesión de calidad mientras construyes frecuencia o recuperas carga.']])
    sessions=[session('Pecho, hombro y tríceps',['Weight Training'],'45–55 min',[torso],'Conserva 2 repeticiones en recámara. Registra peso y repeticiones; no hace falta buscar récords.'),session('Series controladas',['Run'],f'{20+reps*2+(reps-1)*2} min',[quality],'Prioriza regularidad de las repeticiones. El ritmo objetivo del 10K no es una obligación en cada sesión.'),session('Pierna · fuerza útil',['Weight Training'],'35–45 min',[leg],'Si no has recuperado de las series, reduce una serie por ejercicio y conserva margen.'),session('Rodaje Z2 + espalda y bíceps',['Run','Weight Training'],f'{easy+10} + 40–45 min',[easy_block,back],'Dos bloques separados; el rodaje debe permitirte conversar.'),session(tempo['title']+' + bici opcional',['Run','Ride'],'25–40 + 20–30 min',[tempo,block('Bici fácil · opcional',[['Duración','20–30 min'],['Intensidad','Pedaleo cómodo, sin intervalos']])],'Aprovecha la tarde libre. Omite la bici si acumulas cansancio.'),session('Descanso',[],'Libre',[],'Un día libre también forma parte del plan.'),session('Bici larga · base duatlón',['Ride'],'60–90 min' if mode!='progress' else '90–120 min',[block('Fondo cómodo',[['Duración','60–90 min' if mode!='progress' else '90–120 min'],['Intensidad','Conversación cómoda · sin perseguir velocidad']])],'Termina con margen; ajusta la duración a tus salidas recientes.')]
    if mode=='taper':
        sessions[2]=session('Movilidad y descanso',[],'15 min opcionales',[],'Reduce fatiga en la semana de competición.')
        sessions[6]=session('Duatlón Sprint · competición',['Run','Ride'],'Según circuito',[block('Día de competición',[['Preparación','Revisa material, circuito y horarios oficiales'],['Estrategia','Empieza controlado y regula según sensaciones']])],'Tu objetivo principal de esta semana. No añadas una salida larga.')
    pref=str(decode(state,'athleteTrainingLongRideDayV1',0))
    if mode!='taper' and pref=='6':sessions[5],sessions[6]=sessions[6],sessions[5]
    elif mode!='taper' and pref=='-1':sessions[6]=session('Descanso',[],'Libre',[],'Salida larga pausada por tu preferencia.')
    names=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
    plans={}
    for i,p in enumerate(sessions):
        key=(monday+dt.timedelta(days=i)).isoformat();plans[key]={**p,'key':key,'day':names[i]}
    from hybrid_program import configure
    draft = {'week':monday.isoformat(),'generated_at':now.isoformat(),'mode':mode,'plans':plans,'basis':{'sessions_28d':len(recent),'runs_28d':len(runs),'minutes_28d':round(sum(map(minutes,recent))),'load_change_pct':round((recent_load/old_load-1)*100) if old_load else None},'note':'Propuesta ajustable basada en actividades guardadas. Los cambios manuales tienen prioridad.'}

    return configure(draft,state,monday,now,decode)
