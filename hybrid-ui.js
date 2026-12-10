/* Programme navigation and honest sport-level adherence, no invented completion. */
function trainingAdherence(plans,activities,today){
 const seen=new Set(),rows=(activities||[]).filter(a=>{const id=String(a.strava_id||a.id||[a.date,a.sport,a.moving_s,a.distance_km].join('|'));if(seen.has(id)||String(a.date).slice(0,10)>today)return false;seen.add(id);return true;});
 return plans.map(p=>{const actual=rows.filter(a=>String(a.date).slice(0,10)===p.key),sports=[...new Set(p.sports||[])],matched=sports.filter(s=>actual.some(a=>a.sport===s)),missing=sports.filter(s=>!matched.includes(s));return {key:p.key,day:p.day,title:p.title,matched,missing,actual:actual.length,status:actual.length?(missing.length?'Actividad distinta o parcial':'Disciplinas registradas'):p.key>today?'Por llegar':!sports.length?'Descanso previsto':p.key===today?'Pendiente de hoy':'Sin registro',past:p.key<today};});
}
function renderHybridHub(ctx){
 const {parent,goals,server,plans,activities,today,adaptation}=ctx;
 parent.querySelector('.training-roadmap')?.remove();
 document.getElementById('training')?.classList.add('has-hybrid-hub');
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const hub=el('section',null,'hybrid-hub');parent.prepend(hub);
 const active=!!goals.hybrid?.enabled;
 const heading=el('div',null,'hybrid-heading');heading.append(el('span','MI PROYECTO · PASO A PASO','hybrid-kicker'),el('h2','Tu camino, a tu ritmo.'));
 const settings=el('button',active?'Ajustar objetivos':'Configurar mi preparación');settings.type='button';heading.append(settings);hub.append(heading);
 const dateLabel=value=>new Date(value+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});
 const raceDate=goals.date||'2027-02-07',days=Math.max(0,Math.ceil((new Date(raceDate+'T12:00:00')-new Date(today+'T12:00:00'))/86400000));
 const hero=el('div',null,'project-race-hero');hero.append(el('span','TU PRÓXIMA META','hybrid-kicker'),el('h3','Duatlón Sprint'));
 const countdown=el('div',null,'project-countdown');countdown.append(el('strong',String(days)),el('span','días · '+dateLabel(raceDate)));hero.append(countdown);
 const route=el('div',null,'project-route');for(const [icon,distance,label]of [['🏃','5 km','Empieza con control'],['🚴','20 km','Encuentra tu ritmo'],['🏃','2,5 km','Termina con fuerza']]){const n=el('div');n.append(el('span',icon),el('strong',distance),el('small',label));route.append(n);}hero.append(route);hub.append(hero);
 const adherence=trainingAdherence(plans,activities,today),weekKeys=new Set(plans.map(p=>p.key)),seen=new Set();
 const actual=(activities||[]).filter(a=>{const key=String(a.date).slice(0,10),id=String(a.strava_id||a.id||[a.date,a.sport,a.moving_s,a.distance_km].join('|'));if(!weekKeys.has(key)||key>today||seen.has(id))return false;seen.add(id);return true;});
 const progress=el('section',null,'project-week-pulse');const progressHead=el('div',null,'project-section-head');progressHead.append(el('div','ESTA SEMANA · LO QUE YA SUMA','hybrid-kicker'),el('strong',actual.length+' sesiones registradas'));progress.append(progressHead);
 const steps=el('div',null,'project-day-track');for(const row of adherence){const day=el('div',null,'project-day '+(row.actual?'recorded':row.key===today?'current':row.key<today?'past':'future'));day.append(el('small',row.day.slice(0,3)),el('b',row.actual?'✓':row.key===today?'HOY':!row.missing.length?'—':'·'));day.title=row.day+': '+row.status;day.setAttribute('aria-label',day.title);steps.append(day);}progress.append(steps);
 const sportPulse=el('div',null,'project-sport-pulse');for(const [sport,icon,label]of [['Run','🏃','Carrera'],['Weight Training','🏋️','Fuerza'],['Ride','🚴','Bici']]){const n=actual.filter(a=>a.sport===sport).length;const chip=el('div');chip.append(el('span',icon+' '+label),el('strong',String(n)),el('small','sesiones'));sportPulse.append(chip);}progress.append(sportPulse);progress.append(el('p','Cada sesión cuenta. Los descansos y cambios de agenda forman parte del camino; no hay deuda de entrenamientos.'));hub.append(progress);
 const nextPlan=plans.find(p=>p.key>=today&&(p.sports||[]).length&&(!adherence.find(d=>d.key===p.key)?.actual||adherence.find(d=>d.key===p.key)?.missing.length));
 const action=el('section',null,'project-next-step');action.append(el('span','TU SIGUIENTE PASO','hybrid-kicker'),el('h3',nextPlan?nextPlan.title:'Recupera y prepara la siguiente sesión'),el('p',nextPlan?nextPlan.day+' · '+(nextPlan.duration||'Abre la sesión para ver los bloques'):'El plan se revisa con las actividades que vayas registrando.'));
 const go=el('button','Ver mi plan →');go.type='button';go.onclick=()=>document.getElementById('training-view-plan')?.click();action.append(go);hub.append(action);
 if(active){
  const path=el('section',null,'project-journey');path.append(el('div','TU RECORRIDO','hybrid-kicker'),el('h3','Semanas conectadas contigo'));
  const phases=el('div',null,'project-phase-track');for(const [code,label]of [['base','Base'],['specific','Transiciones'],['taper','Afinar'],['race','Duatlón'],['half','Media']])phases.append(el('span',label,server?.program_phase===code?'active':''));path.append(phases);
  const content=el('div',null,'project-week-list');content.textContent='Preparando tu recorrido…';content.setAttribute('aria-live','polite');path.append(content);hub.append(path);
  const labels={Run:'🏃 Carrera',Ride:'🚴 Bici','Weight Training':'🏋️ Fuerza',Workout:'Actividad'};
  const statuses={recorded:'Registrado',partial:'Registro parcial',unrecorded:'Sin registro',rest:'Descanso',today:'Hoy',upcoming:'Previsto'};
  fetch('/api/training/program').then(async res=>{const data=await res.json();if(!res.ok)throw Error(data.error||'No se pudo cargar');if(!hub.isConnected)return;content.replaceChildren();let visible=0;const more=el('details',null,'project-later');more.append(el('summary','Ver el resto del recorrido'));for(const week of data.weeks){const ev=week.evidence||{},current=ev.status==='current';const d=el('details',null,'project-week-card '+(current?'is-current':''));const sum=el('summary');sum.append(el('span',current?'AHORA':ev.status==='past'?'TU HISTORIA':'PRÓXIMO PASO','hybrid-kicker'),el('strong','Semana del '+dateLabel(week.week)),el('span',week.phase_label||'Plan orientativo','project-week-phase'),el('small',ev.status==='future'?'Propuesta · se revisa con tu actividad':(ev.sessions||0)+' sesiones · '+(ev.active_days||0)+' días activos'));d.append(sum);
   const explanation=ev.status==='future'?(week.basis?.adaptation_reason||'Se ajustará con tus próximos registros.'):'Tu plan guardado, incluidos los cambios que has hecho.';d.append(el('p',explanation));
   const daysGrid=el('div',null,'hybrid-preview-days');for(const p of Object.values(week.plans)){const day=el('details');const row=el('summary');row.append(el('b',p.day),el('span',p.title),el('small',statuses[p.evidence_status]||'Previsto'));day.append(row);
    if(p.actual?.length)day.append(el('p','Registrado: '+p.actual.map(a=>labels[a.sport]||a.sport).join(' + '),'project-recorded'));
    if(p.manual)day.append(el('small','Ajustado por ti · se conserva'));
    day.append(el('p',p.purpose));for(const g of p.groups||[]){day.append(el('h4',g.title));const ul=el('ul');for(const [name,dose]of g.items||[])ul.append(el('li',name+' — '+dose));day.append(ul);}daysGrid.append(day);}d.append(daysGrid);
   if(visible<3||current){content.append(d);visible++;}else more.append(d);
  }if(more.children.length>1)content.append(more);content.append(el('p',data.note,'project-evidence-note'));}).catch(e=>{content.textContent='No hemos podido cargar el recorrido. Vuelve a abrir Mi proyecto con conexión.';});
 }
 const second=el('details',null,'project-secondary-goal');second.append(el('summary','DESPUÉS · Media maratón 21,1 km'),el('p','Objetivo sub 5:00/km; 4:40–4:50/km sigue siendo una aspiración por validar. Mantener fuerza y músculo forma parte del proyecto.'),el('small',goals.hybrid?.half_date?dateLabel(goals.hybrid.half_date):'Marzo–abril · fecha por confirmar'));hub.append(second);
 settings.onclick=()=>{
  const dialog=el('dialog',null,'hybrid-settings'),form=el('form');dialog.append(form);form.append(el('h2','Tu preparación, a tu medida'),el('p','Guardaremos estos objetivos en tu cuenta. Los días pasados y tus cambios manuales se mantienen.'));
  const field=(title,type,value)=>{const label=el('label',title),input=el('input');input.type=type;input.value=value||'';label.append(input);form.append(label);return input;};
  const start=field('Inicio del programa','date',goals.hybrid?.start||today),race=field('Duatlón Sprint','date',goals.date||'2027-02-07');
  const endDate=new Date(today+'T12:00:00');endDate.setDate(endDate.getDate()+13);const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const indoor=field('Solo bici de gimnasio hasta','date',goals.hybrid?.indoor_until||iso(endDate)),half=field('Media maratón · opcional','date',goals.hybrid?.half_date||'');
  form.append(el('p','Horario de referencia: trabajo 9–19 h; cinta entre semana. Tres fuerzas principales y cuarta de torso opcional.'));
  const status=el('p');status.setAttribute('role','status');form.append(status);const buttons=el('div',null,'hybrid-chips'),save=el('button','Guardar y adaptar'),cancel=el('button','Cancelar');save.type='submit';cancel.type='button';cancel.onclick=()=>{dialog.close();dialog.remove();};buttons.append(save,cancel);form.append(buttons);
  form.onsubmit=async e=>{e.preventDefault();if(!start.value||!race.value||!indoor.value||race.value<start.value||(half.value&&half.value<=race.value)){status.textContent='Revisa las fechas: el duatlón debe ir después del inicio y la media después del duatlón.';return;}save.disabled=true;try{const merged={...goals,name:'Duatlón Sprint',date:race.value,hybrid:{enabled:true,start:start.value,indoor_until:indoor.value,half_date:half.value||null,race_km:[5,20,2.5],half_target_sec_km:300,half_aspiration_sec_km:[280,290],strength_priority:true}};localStorage.setItem('athleteGoalsV1',JSON.stringify(merged));if(localStorage.getItem('athleteTrainingLongRideDayV1')===null)localStorage.setItem('athleteTrainingLongRideDayV1','6');await window.flushAthleteStateSync();await loadTrainingServerPlan();dialog.close();dialog.remove();}catch(e){status.textContent='No se ha podido confirmar el guardado. Reintenta con conexión.';save.disabled=false;}};
  document.body.append(dialog);dialog.showModal();dialog.addEventListener('cancel',()=>dialog.remove());
 };
}
if(typeof module!=='undefined')module.exports={trainingAdherence};
