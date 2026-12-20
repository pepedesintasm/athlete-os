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
    keep=isinstance(cfg.get('athlete'),dict) and cfg['athlete'].get('keepIntensity') is True
    today=now.date();phase=phase_for(monday,race,start);week_index=max(0,(monday-start).days//7)
    course=cfg.get('valdebebas') if race.isoformat()=='2027-02-07' else None
    if not isinstance(course,dict):course={}
    def ref(name):
        try:
            a,b=map(int,str(course.get(name,'')).split(':'))
            if 2<=a<=10 and 0<=b<60:return a*60+b
        except ValueError:pass
    def pace(seconds):return f'{seconds//60}:{seconds%60:02}'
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
        if d>=today-dt.timedelta(days=2) and (n.get('feeling')=='bad' or n.get('training_signal') in ('fatigue','pain') or (not keep and str(n.get('effort')) in ('8','9','10'))):bad=True
    for key,n in notes.items() if isinstance(notes,dict) else []:
        if not isinstance(n,dict) or not key.startswith(('plan:','strength:')):continue
        try:context_day=dt.date.fromisoformat(n.get('date',''))
        except (ValueError,TypeError):continue
        if today-dt.timedelta(days=2)<=context_day<=today and (n.get('training_signal') in ('fatigue','pain') or (not keep and str(n.get('effort')) in ('8','9','10'))):bad=True
    # Compare complete seven-day windows, never an unfinished calendar week.
    recent_run=sum(m for a,d,m in rows if a.get('sport')=='Run' and today-dt.timedelta(days=7)<=d<today)
    prior_run=sum(m for a,d,m in rows if a.get('sport')=='Run' and today-dt.timedelta(days=28)<=d<today-dt.timedelta(days=7))/3
    last_run=max((d for a,d,m in rows if a.get('sport')=='Run'),default=None)
    returning=bool(last_run and (today-last_run).days>=10)
    consistency_drop=prior_run>=30 and recent_run<prior_run*.6
    near_term=monday<=today+dt.timedelta(days=3)
    deload=week_index>0 and week_index%4==3
    reduced=returning or (near_term and (bad or (not keep and (draft['mode']=='recovery' or consistency_drop)))) or deload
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
            sessions[race.weekday()]=s('Duatlón Sprint · 4 / 20 / 4',['Run','Ride'],'Competición',[b('Carrera 1 · 4 km',[['Salida','Primer kilómetro controlado; no persigas el récord de 5K']]),b('Bici · 20 km',[['Estrategia','Esfuerzo sostenible y atención al circuito y normas oficiales']]),b('Carrera 2 · 4 km',[['Salida de T2','Primeros minutos progresivos; aumenta solo si mantienes técnica']])],'Revisa horarios, casco, dorsal y transiciones. No hay un ritmo de competición validado todavía.')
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
    if phase in ('base','specific','taper','race'):
        # A provisional progression, not invented future fitness. All doses remain
        # anchored to recorded sessions and are recalculated when the week arrives.
        readiness=len(runs)>=6 and not returning
        cycle=week_index%4
        step=min(2,cycle)
        run_cap=min(45,max(25,round(median)+8))
        easy_minutes=min(35,max(20,round(median/5)*5))
        long_anchor=statistics.mean(sorted(rides)[-2:]) if rides else 30
        long_minutes=min(100,max(30,round(long_anchor/5)*5)+5*step)
        if indoor:long_minutes=min(75,long_minutes)
        def intervals(title,sport,count,work,recovery,effort,warm=10,cool=7):
            seg=[segment('Calentar',warm,2)]
            for i in range(count):
                seg.append(segment(f'Bloque {i+1}',work,effort))
                if i<count-1:seg.append(segment('Recuperar',recovery,2))
            seg.append(segment('Soltar',cool,2))
            return endurance(title,sport,seg,'Mantén todas las repeticiones regulares. El esfuerzo es orientativo, no un umbral medido. Acorta si no sostienes técnica o recuperación.')
        def base_ride(minutes):
            return endurance(ride_title+' · resistencia','Ride',[segment('Calentar',5,2),segment('Resistencia cómoda',max(10,minutes-10),3),segment('Soltar',5,2)],'Base aeróbica a ritmo de conversación. Tiempo orientativo apoyado en tus salidas registradas; no persigas velocidad media.')
        # One run-quality session per week, alternating the stimulus. Friday is
        # available after work; bike quality is separated from Wednesday by 48h.
        tempo=week_index%2==1
        count,work,recovery=(2,6+step,3) if tempo else (4,2 if phase=='base' else 3,2)
        while 10+count*work+(count-1)*recovery+7>run_cap and count>2:count-=1
        run_quality=intervals(('Tempo / umbral controlado' if tempo else 'Series aeróbicas')+f' · {count} × {work} min','Run',count,work,recovery,6 if tempo else 7)
        bike_count,bike_work=(3,4+step) if phase=='base' else (3,6+step)
        bike_quality=intervals(f'Bici · {bike_count} × {bike_work} min sostenidos','Ride',bike_count,bike_work,3,6,warm=8,cool=6)
        if len(rides)<3:bike_quality=base_ride(25+5*step)
        third_run=easy_session(20 if len(runs)<10 else 25)
        easy_run=easy_session(easy_minutes)
        long_ride=base_ride(long_minutes)
        focus=('Sostener el ritmo' if tempo else 'Mejorar la economía de carrera')+' · bici por bloques'
        if reduced or not readiness:
            run_quality=easy_session(max(20,easy_minutes-5))
            bike_quality=base_ride(20 if reduced else 30)
            long_ride=base_ride(max(25,round(long_minutes*.75)))
            easy_run=easy_session(max(20,easy_minutes-5))
            third_run=easy_session(20)
            focus='Descarga y asimilación' if deload else 'Recuperar sensaciones' if reduced else 'Consolidar frecuencia antes de la calidad'
        # Two sport sessions share Friday. The short third run is not another
        # hard workout; it becomes a specific transition closer to the duathlon.
        transition=phase=='specific' and readiness and not reduced
        if transition:
            # Progress by weeks to the event, independent of the project start.
            stage=max(0,min(2,(34-(race-monday).days)//7))
            sustained=min((8,12,16)[stage],max(6,round(median*.55)))
            effort=(3,4,5)[stage] if len(rides)>=3 else 3
            third_run=endurance('Carrera tras T2','Run',[
                segment('Encontrar la zancada',4,2),
                segment('Ritmo estable',sustained,effort),
                segment('Soltar',4,2)],'Corre con control tras la bici.')
            if stage==2:
                bike_quality=base_ride(min(40,long_minutes))
            focus='Segunda carrera de 4 km · '+str(sustained)+' min estables tras la bici'
        if course and phase in ('base','specific') and readiness and not reduced:
            left=(race-monday).days
            if left==41:
                run_quality=intervals('Cuestas · 5 × 90 s','Run',5,1.5,1.5,7)
                run_quality['purpose']='Sube con pasos cortos, baja al trote. En cinta usa pendiente moderada. Practica la remontada del primer 4 km.'
                focus='Subidas controladas · sostener el esfuerzo al coronar'
            elif left==27:
                run_quality=intervals('Ritmo sostenido · 2 × 7 min','Run',2,7,3,6)
                tempo=True
            elif left==20:
                run_quality=intervals('Afinar en llano · 4 × 2 min','Run',4,2,2,7)
                tempo=False
            if ref('reps') and left in (48,27,20):
                target=ref('reps')+(17 if tempo else 0)
                for x in run_quality['segments']:
                    if x['effort']>=6:x['pace']=pace(target)
                run_quality['purpose']=f'En llano o cinta, referencia {pace(target)}/km. Prioriza el esfuerzo y termina con margen.'
            if transition and len(rides)>=3 and left in (27,20):
                if left==27:
                    bike_quality=intervals('Bici · cuestas', 'Ride',3,5,3,6,warm=8,cool=5)
                else:
                    bike_quality=intervals('Bici · dos vueltas','Ride',2,12,3,6,warm=8,cool=5)
                focus='T2 · '+str(sustained)+' min estables después de la bici'
        friday_segments=[{**x,'label':'Bici · '+x['label'],'sport':'Ride'} for x in bike_quality['segments']]+[{**x,'label':'Carrera · '+x['label'],'sport':'Run'} for x in third_run['segments']]
        friday=s('Transición bici → carrera' if transition else 'Bici por bloques + rodaje fácil',['Ride','Run'],sum(x['minutes'] for x in friday_segments),[b(ride_title,bike_quality['groups'][0]['items']),b('Carrera tras la bici' if transition else 'Rodaje fácil',third_run['groups'][0]['items'])],('Pasa de la bici a correr sin pausa innecesaria. Pasos cortos al salir, ritmo uniforme después. Reserva para completar los 4 km finales el día de la prueba.' if transition else 'Puedes separar los dos bloques en el día. El rodaje es fácil; no añadas otro tempo.'),segments=friday_segments)
        if course and transition:
            friday['purpose']='En las rampas regula por esfuerzo. Cambia de calzado, corre 4 min suaves y estabiliza la zancada. Anota ambos parciales y el esfuerzo.'
            if left==20 and len(rides)>=3 and sustained>=14:
                opening=[dict(segment('Carrera · activar',5,2),sport='Run'),dict(segment('Carrera · control',5,5),sport='Run')]
                friday['segments']=opening+friday_segments
                friday['groups'].insert(0,b('Primera carrera',[['Activar','5 min suaves'],['Control','5 min a esfuerzo 5/10']]))
                friday['planned_minutes']+=10
                friday['duration']=str(friday['planned_minutes'])+' min'
                friday['title']='Ensayo corto · correr → bici → correr'
                friday['purpose']='Ensaya ambos cambios, sin buscar marca. Bici uniforme en dos bloques. Corre el último tramo de menos a más, sin forzar en las cuestas.'
                easy_run=easy_session(max(20,easy_minutes-10))
                long_ride=base_ride(min(50,long_minutes))
                focus='Ensayo de Valdebebas · dos transiciones'
        if phase=='taper':
            easy_run=easy_session(25)
            run_quality=intervals('Afinar · 3 × 2 min','Run',3,2,2,6,warm=8,cool=6)
            bike_quality=intervals('Bici · recordar ritmo','Ride',3,2,2,6,warm=8,cool=6)
            third_run=easy_session(20);long_ride=base_ride(min(40,long_minutes))
            friday=s('Bici corta + rodaje fácil',['Ride','Run'],44,[b(ride_title,bike_quality['groups'][0]['items']),b('Rodaje fácil',third_run['groups'][0]['items'])],'Menos volumen; conserva sensaciones y evita fuerza de pierna exigente.',segments=bike_quality['segments']+third_run['segments'])
            focus='Llegar fresco · menos volumen, toques de ritmo'
        sessions=[easy_run,rest(),run_quality,rest(),friday,rest(),long_ride]
        if phase=='race':
            sessions=[easy_session(20),base_ride(20),intervals('Activación · 3 × 1 min','Run',3,1,2,6,warm=8,cool=5),rest(),base_ride(15),rest(),rest()]
            sessions[race.weekday()]=s('Duatlón Sprint · 4 / 20 / 4',['Run','Ride'],'Competición',[b('Carrera 1 · 4 km',[['Salida','Primer km controlado. Mantén un ritmo uniforme hasta T1 sin esprintar.']]),b('Bici · 20 km',[['Esfuerzo','Pedalea estable. Suelta un desarrollo en el último km para preparar T2.']]),b('Carrera 2 · 4 km',[['Salida de T2','Primer km con pasos cortos, km 2–3 estables. Acelera en el último si mantienes la técnica.']])],'Confirma horarios y circuito. No añadimos una predicción de ritmo sin una prueba reciente validada.')
            focus='Semana de carrera · frescura y confianza'
        # Recovery overrides also apply in taper; pain/fatigue are not waived.
        if near_term and bad and phase in ('taper','race'):
            for i,x in enumerate(sessions):
                if isinstance(x.get('planned_minutes'),(int,float)) and x.get('sports'):
                    sessions[i]=easy_session(20) if x['sports']==['Run'] else base_ride(20)
            focus='Revisar recuperación antes de la competición'
        draft['week_focus']=focus
        draft['progression_conditional']=monday>today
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
    if cfg.get('calendar_enabled') and phase in ('base','specific','taper','race'):
        dates=[monday+dt.timedelta(days=i) for i in range(7)]
        blocked={i for i,d in enumerate(dates) if d.isoformat() in (cfg.get('unavailable') or [])}
        holidays=cfg.get('holidays') or []
        if phase in ('base','specific','taper') and not (near_term and bad):
            # Spread the same volume over five days when availability permits.
            if len(blocked)>=3:
                sessions=[easy_run,rest(),run_quality,rest(),friday,rest(),long_ride]
                if blocked=={0,2,4}:
                    # Avoid consecutive bike days on the short Christmas week.
                    sessions=[rest(),run_quality,rest(),base_ride(min(40,long_ride["planned_minutes"])),rest(),easy_run,friday]
                    if not reduced:
                        # Keep Sunday's combination aerobic after Saturday's run.
                        light=base_ride(25)
                        parts=[{**x,'sport':sport} for sport,part in [('Ride',light),('Run',third_run)] for x in part['segments']]
                        sessions[6]=s('Bici suave + rodaje fácil',['Ride','Run'],sum(x['minutes'] for x in parts),light['groups']+third_run['groups'],'Ambos bloques cómodos. Puedes separarlos.',segments=parts)
                        focus='Una sesión de calidad y un enlace suave'
            elif transition and not blocked and dates[1].isoformat() in holidays:
                sessions=[easy_run,long_ride,rest(),run_quality,rest(),friday,rest()]
            elif 4 in blocked or dates[1].isoformat() in holidays:
                sessions=[easy_run,bike_quality,rest(),run_quality,rest(),third_run,long_ride]
            else:
                sessions=[easy_run,rest(),run_quality,rest(),bike_quality,third_run,long_ride]
                if transition and not blocked:
                    # Keep Saturday free between the brick and endurance ride.
                    sessions[4:6]=[friday,rest()]
        # Opt-in through a saved 30-minute running test for this course.
        left=(race-monday).days
        profile=cfg.get('athlete') or {}
        try:
            mm,ss=map(int,profile.get('test30','').split(':'))
            test=60*mm+ss if 2<=mm<=9 and 0<=ss<60 else None
        except (ValueError,AttributeError):test=None
        if course and test and left in (48,41,34,27,20,13,6) and not (near_term and bad) and not returning:
            stage=(48-left)//7
            low=not readiness or len(rides)<2 or (reduced and not deload)
            def paced(item,seconds):
                for part in item['segments']:
                    if part['effort']>=6:part['pace']=pace(seconds)
                item['purpose']=f'En llano, {pace(seconds)}/km. En subida mantén el esfuerzo. Termina con margen.'
                item['groups'][0]['items']=[[x['label'],f"{x['minutes']:g} min · "+(x['pace']+'/km' if 'pace' in x else 'suave')] for x in item['segments']]
                return item
            if left==6:
                if not low:sessions[2]=paced(sessions[2],test+6)
            else:
                n,work,offset=[(0,0,0),(4,3,0),(3,3,12),(3,6,9),(4,2,-3),(3,2,6)][stage]
                quality=easy_session(30) if low or not n else paced(intervals(f'{"Series" if offset<=0 else "Tempo"} · {n} × {work} min','Run',n,work,2,7 if offset<=0 else 6),test+offset)
                if not n and not low:quality['purpose']='Tras el test, rodaje conversacional. Sin series.'
                easy_day=easy_session(min(easy_minutes,25 if stage in (2,4,5) else 35))
                base=base_ride(min(long_minutes,[40,60,45,75,45,35][stage],35 if low else 90))
                bike_min,run_min,delta=[(25,10,83),(35,12,53),(25,10,83),(42,17,28),(45,20,18),(22,9,23)][stage]
                if low:bike_min,run_min,delta=20,8,83
                rehearsal=stage==4 and not low
                timed=stage>=3 and not low
                ride=base_ride(bike_min)
                if not low and stage in (1,3,4):
                    count,length=[(2,5),(3,7),(2,12)][(1,3,4).index(stage)]
                    ride=intervals('Bici','Ride',count,length,3,6,warm=10,cool=bike_min-10-count*length-3*(count-1))
                parts=[];groups=[]
                def append_leg(name,sport,blocks):
                    parts.extend(dict(x,sport=sport) for x in blocks)
                    groups.append(b(name,[[x['label'],f"{x['minutes']:g} min · "+(x['pace']+'/km' if x.get('pace') else f"RPE {x['effort']}/10")] for x in blocks]))
                if rehearsal:append_leg('Primera carrera','Run',[segment('Activar',7,2),dict(segment('Carrera inicial',5,6),pace=pace(test+15))])
                append_leg('Bici','Ride',ride['segments'])
                append_leg('Carrera tras T2','Run',[segment('Zancada corta',3,3),dict(segment('Ritmo estable',run_min-5,6 if timed else 3),pace=pace(test+delta)),segment('Soltar',2,2)])
                minutes=sum(x['minutes'] for x in parts)
                brick=s('Ensayo · carrera → bici → carrera' if rehearsal else f'T2 · {bike_min} min bici + {run_min} min carrera',['Ride','Run'],minutes,groups,
                    ('Practica T1 y T2. ' if rehearsal else '')+'Deja el calzado preparado. Baja de la bici, cambia y corre sin pausa larga. Cronometra el cambio aparte. '+('Regula por esfuerzo en las cuestas.' if timed else 'Mantén conversación cómoda.'),segments=parts)
                sessions=[easy_day,rest(),quality,rest(),brick,rest(),base]
                if stage==0:sessions=[rest(),quality,rest(),base,rest(),easy_day,brick]
                if stage in (1,2):sessions=[easy_day,base,rest(),quality,rest(),brick,rest()]
                focus=['Asimilar el test','Primeros bloques de bici','Descarga técnica','Correr con ritmo tras la bici','Ensayo de ambas transiciones','Afinar sin acumular fatiga'][stage]
                draft['week_focus']=('Recuperación' if low else focus)+f' · T2 de {run_min} min'
        for i in sorted(blocked):
            if dates[i]<today or dates[i]==race:continue
            item=sessions[i]
            free=[j for j,x in enumerate(sessions) if j not in blocked and dates[j]>=today and dates[j]!=race and not x['sports']]
            if item['sports'] and free and phase!='race':
                sessions[min(free,key=lambda j:abs(j-i))]=item
            sessions[i]={**rest(),'title':'Día libre','purpose':'Sin disponibilidad. No hay que compensar esta sesión.','unavailable':True}
        for d,item in zip(dates,sessions):
            if 'Ride' not in item['sports'] or d==race:continue
            outside=d>indoor_end and (d.weekday()>=4 or d.isoformat() in holidays)
            item['indoor']=not outside
            mode='Bici exterior' if outside else 'Bici indoor'
            suffix=' · viernes tarde' if outside and d.weekday()==4 and d.isoformat() not in holidays else ''
            item['title']=item['title'].replace(ride_title,'Bici').replace('Bici indoor','Bici')
            if item['title'].startswith('Bici'):
                item['title']=mode+item['title'][4:]+suffix
            else:
                item['title']+=' · '+('exterior' if outside else 'indoor')+suffix
            if item['groups']:
                group_index=1 if item['groups'][0]['title']=='Primera carrera' else 0
                item['groups'][group_index]['title']=mode
        indoor=all(x.get('indoor',False) for x in sessions if 'Ride' in x['sports'])
    if course:
        for i,item in enumerate(sessions):
            if monday+dt.timedelta(days=i)==race and phase=='race':
                item['purpose']='Valdebebas · controla la bajada inicial. Reserva para la subida desde el km 2,5. Dos vueltas en bici a esfuerzo estable. Última carrera en subida entre los km 2,5 y 3,5.'
            elif item['title']=='Rodaje fácil' and ref('easy'):
                item['purpose']=f"En llano, alrededor de {pace(ref('easy'))}/km si puedes conversar. Afloja en subida o con piernas cargadas."
            elif item['sports']==['Ride'] and item.get('indoor'):
                item['purpose']+=' Anota vatios medios y esfuerzo en la misma bici para comparar.'
    # Protect only imminent demanding sessions. Do not shift missed load to later days.
    athlete=cfg.get('athlete')
    if isinstance(athlete,dict) and athlete and phase in ('base','specific','taper','race'):
        leg_dates=set()
        hard_cardio=set()
        for a,d,minutes in rows:
            if not today-dt.timedelta(days=2)<=d<=today:continue
            if a.get('sport')=='Weight Training':
                n=notes.get('strength:'+d.isoformat(),{}) if isinstance(notes,dict) else {}
                if n.get('muscle')=='Pierna' and n.get('state') not in ('cancelled','skipped'):leg_dates.add(d)
            elif a.get('sport') in ('Run','Ride'):
                threshold=athlete.get(a['sport'])
                if isinstance(threshold,(float,int)) and 80<=threshold<=230 and minutes>=15 and isinstance(a.get('avg_hr'),(float,int)) and a['avg_hr']>=threshold:hard_cardio.add(d)
        for k,n in notes.items() if isinstance(notes,dict) else []:
            if k.startswith('strength:') and isinstance(n,dict) and n.get('state')=='done' and n.get('muscle')=='Pierna':
                try:leg_dates.add(dt.date.fromisoformat(k[9:]))
                except ValueError:pass
        for i,item in enumerate(sessions):
            date=monday+dt.timedelta(days=i)
            if date<today or date==race or item.get('unavailable'):continue
            if not any(x['effort']>=6 for x in item.get('segments',[])):continue
            legs=any(d<=today and 0<=(date-d).days<=1 for d in leg_dates)
            hard=any(0<=(date-d).days<=1 for d in hard_cardio)
            if not (hard or (legs and not keep)):continue
            if any(d==date and a.get('sport') in item['sports'] for a,d,_ in rows):continue
            reason='Pierna reciente' if legs else 'Pulso medio al nivel del umbral registrado'
            for seg in item['segments']:
                seg['effort']=min(3,seg['effort'])
                seg.pop('pace',None)
                if seg['effort']==3:seg['label']='Ritmo fácil'
            item.update(title='Recuperación · '+('bici y carrera' if len(item['sports'])>1 else 'bici' if 'Ride' in item['sports'] else 'carrera'),
                        purpose=reason+'. Mantén conversación cómoda. Acorta si sigues cargado.',
                        groups=[b('Bici suave' if sport=='Ride' else 'Carrera suave', [[x['label'],f"{x['minutes']:g} min · esfuerzo {x['effort']}/10"] for x in item['segments'] if x.get('sport',sport)==sport]) for sport in item['sports']])
            draft['week_focus']=reason+' · intensidad reducida'
    names=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
    plans={}
    for i,p in enumerate(sessions):
        key=(monday+dt.timedelta(days=i)).isoformat();plans[key]={**p,'key':key,'day':names[i]}
    optional=b('Cuarta fuerza · opcional, torso',[['Cuándo','Solo si recuperas bien y cabe en tu horario; no sacrifiques el descanso'],['Elevaciones laterales','2 × 12–15 · 60 s'],['Curl de bíceps','2 × 10–12 · 60 s'],['Tríceps en polea','2 × 10–14 · 60 s'],['Margen','3 repeticiones en reserva; omitir en descarga o competición']])
    draft.update(plans=plans,mode='taper' if phase=='race' else 'recovery' if reduced or phase=='recover' else 'build',program_version=3,program_phase=phase,phase_label=LABELS[phase],indoor=indoor,optional_strength=None,program_note='Objetivo de media: <5:00/km; 4:40–4:50/km es aspiracional, no un ritmo demostrado. La fuerza la añades tú; su carga cuenta para adaptar carrera y bici. Dosis revisables tras cada actividad.',basis={**draft['basis'],'run_minutes_week':round(weekly),'run_frequency':round(len(runs)/4,1),'dose_reduced':reduced,'recent_run_minutes':round(recent_run),'reference_run_minutes':round(prior_run),'adaptation_reason':('Propuesta condicionada a completar las semanas previas y recuperar bien. ' if monday>today else '')+('Retomar tras una pausa: carrera fácil y menor dosis.' if returning else 'Menos carrera registrada en los últimos 7 días: consolidar antes de subir.' if consistency_drop and near_term else 'Dosis reducida por carga, sensaciones o descarga prevista.' if reduced else 'Mantener la dosis apoyada en tus sesiones recientes; no recuperar sesiones perdidas.')})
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
        if not p.get('unavailable') and isinstance(overrides,dict) and isinstance(overrides.get(key),dict):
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
