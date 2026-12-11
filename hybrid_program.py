"""Account-configured hybrid programme; future weeks are conditional previews."""
import datetime as dt
import statistics

def phase_for(monday, race, start):
    delta=(race-monday).days
    if delta<0:return 'recover' if delta>=-7 else 'half'
    if delta<=6:return 'race'
    if delta<=13:return 'taper'
    if delta<=34:return 'specific'
    return 'base'

LABELS={'base':'Consolidar frecuencia','specific':'Unir bici y carrera','taper':'Afinar y descargar','race':'Semana del duatlón','recover':'Recuperar y valorar','half':'Construir la media maratón'}

def configure(draft,state,monday,now,decode):
    goals=decode(state,'athleteGoalsV1',{})
    cfg=goals.get('hybrid') if isinstance(goals,dict) else None
    if not isinstance(cfg,dict) or not cfg.get('enabled'):return draft
    try:race=dt.date.fromisoformat(goals['date']);start=dt.date.fromisoformat(cfg['start']);indoor_end=dt.date.fromisoformat(cfg['indoor_until'])
    except (ValueError,TypeError,KeyError):return draft
    today=now.date();phase=phase_for(monday,race,start);week_index=max(0,(monday-start).days//7)
    activities=decode(state,'athleteLocalActivitiesV1',[]);notes=decode(state,'athleteActivityNotes',{});seen=set();rows=[]
    for a in activities if isinstance(activities,list) else []:
        if not isinstance(a,dict):continue
        try:d=dt.date.fromisoformat(str(a.get('date',''))[:10]);minutes=float(a.get('moving_s') or a.get('elapsed_s') or 0)/60
        except (ValueError,TypeError):continue
        uid=str(a.get('strava_id') or a.get('id') or (a.get('date'),a.get('sport'),minutes))
        if uid in seen or d>today or d<today-dt.timedelta(days=27):continue
        seen.add(uid)
        if minutes>0:rows.append((a,d,minutes))
    runs=[r[2] for r in rows if r[0].get('sport')=='Run'];rides=[r[2] for r in rows if r[0].get('sport')=='Ride']
    # History anchors doses: previewing a distant week never assumes sessions were completed.
    weekly=sum(runs)/4;median=statistics.median(runs) if runs else 25
    easy=max(15,min(35,round(median*.65/5)*5))
    quality=max(22,min(38,round(median)))
    third=max(10,min(25,round(weekly*.25)))
    bike=max(25,min(60,round(statistics.median(rides)))) if rides else 30
    bad=False
    for a,d,_ in rows:
        key=f"{a.get('date','')}|{a.get('sport','')}|{a.get('distance_km',0)}|{a.get('moving_s',0)}"
        n=notes.get(key,{}) if isinstance(notes,dict) else {}
        if d>=today-dt.timedelta(days=2) and (n.get('feeling')=='bad' or n.get('training_signal') in ('fatigue','pain') or str(n.get('effort')) in ('8','9','10')):bad=True
    for key,n in notes.items() if isinstance(notes,dict) else []:
        if not isinstance(n,dict) or not key.startswith(('plan:','strength:')):continue
        try:context_day=dt.date.fromisoformat(n.get('date',''))
        except (ValueError,TypeError):continue
        if today-dt.timedelta(days=2)<=context_day<=today and n.get('training_signal') in ('fatigue','pain'):bad=True
    # Compare complete seven-day windows, never an unfinished calendar week.
    recent_run=sum(m for a,d,m in rows if a.get('sport')=='Run' and today-dt.timedelta(days=7)<=d<today)
    prior_run=sum(m for a,d,m in rows if a.get('sport')=='Run' and today-dt.timedelta(days=28)<=d<today-dt.timedelta(days=7))/3
    last_run=max((d for a,d,m in rows if a.get('sport')=='Run'),default=None)
    returning=bool(last_run and (today-last_run).days>=10)
    consistency_drop=prior_run>=30 and recent_run<prior_run*.6
    reduced=draft['mode']=='recovery' or bad or returning or consistency_drop or (week_index>0 and week_index%4==3)
    if reduced:easy=max(15,easy-5);quality=max(20,quality-5);third=10;bike=max(20,bike-10)
    def b(title,items):return {'title':title,'items':items}
    def s(title,sports,minutes,groups,purpose,**extra):
        return {'title':title,'sports':sports,'type':'strength' if 'Weight Training' in sports else 'run' if 'Run' in sports else 'ride' if sports else 'rest','duration':f'{minutes} min' if isinstance(minutes,(int,float)) else minutes,'planned_minutes':minutes if isinstance(minutes,(int,float)) else None,'groups':groups,'purpose':purpose,'tags':['Plan híbrido',LABELS[phase]],'hybrid':True,**extra}
    rest=lambda:s('Descanso',[],0,[],'No acumules aquí las sesiones que no pudiste hacer.')
    run=lambda mins,title='Rodaje fácil':b(title,[['Preparar','5 min muy suaves'],['Bloque principal',f'{max(0,mins-10)} min · RPE 3/10 · frases completas'],['Terminar','5 min suaves']])
    sets=2 if reduced else 3
    push=b('Pecho, hombro y tríceps',[['Press banca',f'{sets} × 6–10 · 2 min'],['Press inclinado o aperturas',f'{sets} × 8–12 · 90 s'],['Press militar','2 × 8–10 · 90 s'],['Tríceps en polea','2 × 10–14 · 60–90 s']])
    pull=b('Espalda y bíceps',[['Jalón o dominadas',f'{sets} × 6–10 · 2 min'],['Remo sentado',f'{sets} × 8–12 · 90 s'],['Remo con mancuerna','2 × 10 por lado · 90 s'],['Curl de bíceps','2 × 10–12 · 60–90 s']])
    legs=b('Pierna',[['Sentadilla o prensa',f'{sets} × 6–8 · 2 min'],['Peso muerto rumano',f'{sets} × 8 · 2 min'],['Curl femoral','2 × 10–12 · 90 s'],['Gemelos y sóleo','2 × 12–15 · 60 s']])
    is_tempo=week_index%2==1
    reps=max(2,min(5,(quality-14)//4))
    q=b('Tempo fraccionado' if is_tempo else 'Series controladas',[['Preparar','8 min fáciles'],['Trabajo',f'{reps} × 2 min · RPE '+('6/10 · firme y sostenible' if is_tempo else '7/10 · sin sprintar')],['Recuperar','2 min suaves entre repeticiones'],['Terminar','8 min fáciles']])
    quality=16+reps*2+(reps-1)*2
    if reduced:q=run(quality,'Rodaje fácil · descarga')
    indoor=monday<=indoor_end
    ride_title='Bici indoor' if indoor else 'Bici de base'
    ride=lambda mins:b(ride_title,[['Preparar','5 min cómodos'],['Pedaleo',f'{max(0,mins-10)} min · RPE 3–4/10 · resistencia estable'],['Terminar','5 min suaves'],['Referencia','Usa tiempo y esfuerzo; los kilómetros de la máquina no equivalen a los de carretera.']])
    strength_why='Conserva 2–3 repeticiones en reserva. Mantén cargas conocidas y registra kilos; no buscamos fallo ni un déficit de peso automático.'
    sessions=[s('Rodaje fácil + empuje',['Run','Weight Training'],easy+35,[run(easy),push],'Rodaje en cinta y torso. Si no cabe todo, acorta accesorios; no aceleres el rodaje.'),s('Pierna · mantener fuerza',['Weight Training'],40,[legs],strength_why),s(ride_title+' + espalda y bíceps',['Ride','Weight Training'],30+35,[ride(30),pull],strength_why),s(q['title'],['Run'],quality,[q],'Una sola calidad de carrera esta semana; separada de pierna. Si siguen las agujetas, versión fácil.'),s('Rodaje fácil · tercera carrera',['Run'],third,[b('Rodaje fácil corto',[['Duración total',f'{third} min · primeros y últimos 3 min muy suaves'],['Intensidad','Conversación cómoda · RPE 2–3/10']])],'Sumar frecuencia, no perseguir el ritmo objetivo.'),rest(),s(ride_title+' · fondo controlado',['Ride'],bike,[ride(bike)],'Practica pedaleo estable. Al recuperar la bici, vuelve primero a recorridos conocidos.')]
    # First partial week: retain the leg day rather than losing it to a new Tuesday template.
    if monday<=start<=monday+dt.timedelta(days=6) and start.weekday()==2 and phase=='base':
        sessions[2]=s('Pierna · semana de transición',['Weight Training'],40,[legs],strength_why)
        sessions[3]=s('Rodaje fácil + espalda y bíceps',['Run','Weight Training'],easy+35,[run(easy),pull],'Semana de entrada: no recuperes las series pendientes encima de pierna.')
        sessions[4]=s('Bici indoor + trote fácil',['Ride','Run'],20+third,[ride(20),b('Rodaje fácil corto',[['Duración',f'{third} min · conversación cómoda'],['Orden','Después de la bici, sin prisa ni esfuerzo de competición']])],'Primer contacto suave; omite el trote si las piernas no han recuperado.')
    if phase=='specific' and not reduced:
        sessions[4]=s('Transición bici → carrera',['Ride','Run'],30+third,[ride(30),b('Carrera tras la bici',[['Transición','Baja de la bici, cambia calzado con calma y comprueba sensaciones'],['Carrera',f'{third} min fáciles · primeros 5 min especialmente suaves'],['Objetivo','Adaptar las piernas al cambio, no hacer un test máximo']])],'Sustituye la bici corta del miércoles; no es una tercera salida adicional.')
        sessions[2]=s('Espalda y bíceps',['Weight Training'],35,[pull],strength_why)
    if phase in ('taper','race'):
        sessions[0]=s('Rodaje corto + torso ligero',['Run','Weight Training'],40,[run(20),b('Torso ligero',[[x[0],'2 series cómodas · 3 repeticiones en reserva'] for x in push['items'][:3]])],'Baja volumen, conserva sensaciones; no añadas ejercicios nuevos.')
        sessions[1]=rest();sessions[2]=s('Bici suave',['Ride'],25,[ride(25)],'Pedalea con margen.')
        sessions[3]=s('Carrera de activación',['Run'],20,[run(20)],'Sin acumular fatiga.');sessions[4]=rest();sessions[6]=s('Bici suave',['Ride'],30,[ride(30)],'Termina fresco.')
        if phase=='race':
            sessions[5]=rest()
            sessions[race.weekday()]=s('Duatlón Sprint · 5 / 20 / 2,5',['Run','Ride'],'Competición',[b('Carrera · 5 km',[['Salida','Primer kilómetro controlado; no persigas el récord de 5K']]),b('Bici · 20 km',[['Estrategia','Esfuerzo sostenible y atención al circuito y normas oficiales']]),b('Carrera · 2,5 km',[['Salida de T2','Primeros minutos progresivos; aumenta solo si mantienes técnica']])],'Revisa horarios, casco, dorsal y transiciones. No hay un ritmo de competición validado todavía.')
    elif phase=='recover':
        sessions=[rest(),s('Torso opcional',['Weight Training'],25,[b('Torso suave',[[x[0],'2 series cómodas'] for x in push['items'][:3]])],'Solo si te encuentras recuperado.'),rest(),s('Rodaje de vuelta',['Run'],20,[run(20)],'Solo sin dolor y con sensaciones normales.'),rest(),s('Bici de recuperación',['Ride'],25,[ride(25)],'Opcional.'),s('Rodaje fácil',['Run'],25,[run(25)],'Revisa recuperación antes de construir el siguiente bloque.')]
    elif phase=='half':
        long=min(75,max(30,round(max(runs) if runs else 30)))
        sessions[4]=s('Bici fácil opcional',['Ride'],25,[ride(25)],'Mantén bici sin desplazar la tirada de carrera.')
        sessions[6]=s('Rodaje largo · base media maratón',['Run'],long,[run(long,'Rodaje largo fácil')],'Partimos de tu tirada reciente, sin aumentar por calendario. La fecha de carrera aún debe confirmarse.')
    # Endurance-first programme: strength is added by the athlete, never a quota.
    def segment(label, minutes, effort):
        return {'label':label,'minutes':minutes,'effort':effort}
    def endurance(title,sport,segments,purpose):
        minutes=sum(x['minutes'] for x in segments)
        return s(title,[sport],minutes,[b(title,[[x['label'],f"{x['minutes']:g} min · esfuerzo {x['effort']}/10"] for x in segments])],purpose,segments=segments)
    def easy_session(minutes=30):
        return endurance('Rodaje fácil','Run',[segment('Calentar',5,2),segment('Rodaje',max(10,minutes-10),3),segment('Soltar',5,2)],'Conversación cómoda. El ritmo se adapta a tus sensaciones; no al objetivo de competición.')
    if phase in ('base','specific'):
        warm=[segment('Calentar',10,2)]
        intervals=[]
        for rep in range(reps):
            intervals.append(segment(f'Serie {rep+1}',2,7))
            if rep<reps-1:intervals.append(segment('Recuperar',2,2))
        interval_session=endurance('Series controladas','Run',warm+intervals+[segment('Soltar',6,2)],'Repeticiones controladas, sin sprintar. Si las piernas siguen cargadas, cambia a fácil.')
        third_session=easy_session(max(20,min(35,third+10)))
        if phase=='specific' and not reduced and len(runs)>=10:
            third_session=endurance('Umbral controlado','Run',[segment('Calentar',10,2),segment('Tempo',6,6),segment('Recuperar',3,2),segment('Tempo',6,6),segment('Soltar',6,2)],'Esfuerzo firme y sostenible; no es un test máximo. La fatiga puede convertirlo en rodaje fácil.')
        short_ride=endurance(ride_title,'Ride',[segment('Calentar',5,2),segment('Base',20 if not reduced else 10,3),segment('Soltar',5,2)],'Pedaleo estable. En gimnasio usa tiempo y esfuerzo, no kilómetros equivalentes.')
        long_ride=endurance(ride_title+' · resistencia','Ride',[segment('Calentar',5,2),segment('Base',max(10,bike-10),3),segment('Soltar',5,2)],'Duración apoyada en tus salidas recientes; termina con margen.')
        sessions=[easy_session(max(25,easy)),short_ride,easy_session(25) if reduced else interval_session,rest(),third_session,rest(),long_ride]
        if phase=='specific' and not reduced and week_index%2==0:
            brick=easy_session(max(15,third))
            sessions[4]=s('Transición bici → carrera',['Ride','Run'],30+sum(x['minutes'] for x in brick['segments']),[b(ride_title,short_ride['groups'][0]['items']),b('Carrera tras la bici',brick['groups'][0]['items'])],'Cambio de disciplina suave; sin buscar ritmo máximo.',segments=short_ride['segments']+brick['segments'])
            sessions[1]=rest()
    for session in sessions:
        if phase not in ('base','specific') and 'Weight Training' in session.get('sports',[]):
            session['sports']=[x for x in session['sports'] if x!='Weight Training']
            session['groups']=[g for g in session['groups'] if not any(w in g['title'].lower() for w in ('torso','pecho','espalda','pierna'))]
            if not session['sports']:session.update(rest())
    
    # A confirmed half-marathon date changes the taper; no invented race date.
    try: half_date=dt.date.fromisoformat(cfg.get('half_date') or '')
    except (ValueError,TypeError): half_date=None
    half_race=False
    if phase=='half' and half_date:
        left=(half_date-monday).days
        if 0<=left<=6:
            half_race=True
            sessions=[s('Rodaje breve',['Run'],20,[run(20)],'Mantén frescura.'),s('Torso ligero',['Weight Training'],25,[b('Torso',[[x[0],'2 series cómodas'] for x in push['items'][:3]])],'Sin fallo.'),rest(),s('Rodaje breve',['Run'],20,[run(20)],'Sin buscar ritmo objetivo.'),rest(),rest(),rest()]
            sessions[half_date.weekday()]=s('Media maratón · objetivo por validar',['Run'],'Competición',[b('21,1 km',[['Ritmo','Decídelo con tus sesiones largas y sensaciones recientes; 4:40–4:50 no está garantizado'],['Estrategia','Empieza controlado y regula según tolerancia']])],'Confirma preparación y fecha de inscripción antes de competir.')
        elif left<0:
            sessions=[rest() for _ in range(7)]
            draft['note']='Tras la media, revisa recuperación antes de abrir un nuevo bloque.'
    # Preserve the existing choice of long-session weekend day, except race week.
    if phase not in ('race','recover') and not half_race:
        pref=str(decode(state,'athleteTrainingLongRideDayV1',0))
        if pref=='6':sessions[5],sessions[6]=sessions[6],sessions[5]
        elif pref=='-1' and phase!='half':sessions[6]=rest()
    names=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
    plans={}
    for i,p in enumerate(sessions):
        key=(monday+dt.timedelta(days=i)).isoformat();plans[key]={**p,'key':key,'day':names[i]}
    optional=b('Cuarta fuerza · opcional, torso',[['Cuándo','Solo si recuperas bien y cabe en tu horario; no sacrifiques el descanso'],['Elevaciones laterales','2 × 12–15 · 60 s'],['Curl de bíceps','2 × 10–12 · 60 s'],['Tríceps en polea','2 × 10–14 · 60 s'],['Margen','3 repeticiones en reserva; omitir en descarga o competición']])
    draft.update(plans=plans,mode='taper' if phase=='race' else 'recovery' if reduced or phase=='recover' else 'build',program_version=2,program_phase=phase,phase_label=LABELS[phase],indoor=indoor,optional_strength=None,program_note='Objetivo de media: <5:00/km; 4:40–4:50/km es aspiracional, no un ritmo demostrado. La fuerza la añades tú; su carga cuenta para adaptar carrera y bici. Dosis revisables tras cada actividad.',basis={**draft['basis'],'run_minutes_week':round(weekly),'run_frequency':round(len(runs)/4,1),'dose_reduced':reduced,'recent_run_minutes':round(recent_run),'reference_run_minutes':round(prior_run),'adaptation_reason':'Retomar tras una pausa: carrera fácil y menor dosis.' if returning else 'Menos carrera registrada en los últimos 7 días: consolidar antes de subir.' if consistency_drop else 'Dosis reducida por carga, sensaciones o descarga prevista.' if reduced else 'Mantener la dosis apoyada en tus sesiones recientes; no recuperar sesiones perdidas.'})
    return draft


def project_week(plan, state, today, decode):
    """Reconcile a preview with saved edits and dated evidence, without changing history."""
    import copy
    result=copy.deepcopy(plan)
    overrides=decode(state,'athleteTrainingOverridesV1',{})
    activities=decode(state,'athleteLocalActivitiesV1',[])
    rows=[]; seen=set()
    for a in activities if isinstance(activities,list) else []:
        if not isinstance(a,dict):continue
        date=str(a.get('date',''))[:10]
        try:dt.date.fromisoformat(date)
        except ValueError:continue
        uid=str(a.get('strava_id') or a.get('id') or (a.get('date'),a.get('sport'),a.get('moving_s')))
        if uid in seen or date>today.isoformat():continue
        seen.add(uid);rows.append(a)
    counts={};active_days=set();unrecorded=0
    for key,p in list(result['plans'].items()):
        if isinstance(overrides,dict) and isinstance(overrides.get(key),dict):
            p={**p,**copy.deepcopy(overrides[key]),'key':key,'manual':True}
        actual=[a for a in rows if str(a.get('date',''))[:10]==key]
        summary=[]
        for a in actual:
            sport=a.get('sport','Workout');counts[sport]=counts.get(sport,0)+1;active_days.add(key)
            summary.append({'sport':sport,'title':a.get('name') or sport})
        missing=set(p.get('sports',[]))-{a.get('sport') for a in actual}
        status=('partial' if missing else 'recorded') if actual else 'upcoming' if key>today.isoformat() else 'rest' if not p.get('sports') else 'today' if key==today.isoformat() else 'unrecorded'
        if status=='unrecorded':unrecorded+=1
        p.update(actual=summary,evidence_status=status)
        result['plans'][key]=p
    first=min(result['plans']);last=max(result['plans'])
    result['evidence']={'counts':counts,'active_days':len(active_days),'sessions':sum(counts.values()),'unrecorded_days':unrecorded,'status':'past' if last<today.isoformat() else 'future' if first>today.isoformat() else 'current'}
    return result
