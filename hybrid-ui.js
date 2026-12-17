/* Programme navigation and honest sport-level adherence, no invented completion. */
function trainingAdherence(plans,activities,today){
 const seen=new Set(),rows=(activities||[]).filter(a=>{const id=String(a.strava_id||a.id||[a.date,a.sport,a.moving_s,a.distance_km].join('|'));if(seen.has(id)||String(a.date).slice(0,10)>today)return false;seen.add(id);return true;});
 return plans.map(p=>{const actual=rows.filter(a=>String(a.date).slice(0,10)===p.key),sports=[...new Set(p.sports||[])],matched=sports.filter(s=>actual.some(a=>a.sport===s)),missing=sports.filter(s=>!matched.includes(s));return {key:p.key,day:p.day,title:p.title,matched,missing,actual:actual.length,status:actual.length?(missing.length?'Actividad distinta o parcial':'Disciplinas registradas'):p.key>today?'Por llegar':!sports.length?'Descanso previsto':p.key===today?'Pendiente de hoy':'Sin registro',past:p.key<today};});
}
function renderHybridHub(ctx){
 const {parent,goals,server,activities,today,adaptation}=ctx;
 const plans=ctx.plans.map(p=>enduranceOnlyPlan(p.completedPrescription?{...p.completedPrescription,completion:p.completion}:p));
 parent.querySelector('.training-roadmap')?.remove();
 document.getElementById('training')?.classList.add('has-hybrid-hub');
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const hub=el('section',null,'hybrid-hub');parent.prepend(hub);
 const active=!!goals.hybrid?.enabled;
 const heading=el('div',null,'hybrid-heading');heading.append(el('span','MI PROYECTO · PASO A PASO','hybrid-kicker'),el('h2','Tu camino al duatlón'));
 const settings=el('button',active?'Ajustar objetivos':'Configurar mi preparación');settings.type='button';heading.append(settings);hub.append(heading);
 const dateLabel=value=>new Date(value+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});
 const raceDate=goals.date||'2027-02-07',days=Math.max(0,Math.ceil((new Date(raceDate+'T12:00:00')-new Date(today+'T12:00:00'))/86400000));
 const hero=el('div',null,'project-race-hero');hero.append(el('span','TU PRÓXIMA META','hybrid-kicker'),el('h3','Duatlón Sprint'));
 const countdown=el('div',null,'project-countdown');countdown.append(el('strong',String(days)),el('span','días · '+dateLabel(raceDate)));hero.append(countdown);
 const vb=raceDate==="2027-02-07"&&goals.hybrid?.valdebebas;
 const route=el('div',null,'project-route');for(const [icon,distance,label]of [['🏃','4 km',vb?'≈70 m ↑ · reserva para subir':'Empieza con control'],['🚴','20 km',vb?'2 vueltas · ≈240 m ↑':'Encuentra tu ritmo'],['🏃','4 km',vb?'≈29 m ↑ · subida km 2,5':'Termina con fuerza']]){const n=el('div');n.append(el('span',icon),el('strong',distance),el('small',label));route.append(n);}hero.append(route);hub.append(hero);
 const adherence=trainingAdherence(plans,activities,today);
 const nextPlan=plans.find(p=>p.key>=today&&!p.completion&&(p.sports||[]).length&&(!adherence.find(d=>d.key===p.key)?.actual||adherence.find(d=>d.key===p.key)?.missing.length));
 const action=el('section',null,'project-next-step');action.append(el('span','TU SIGUIENTE PASO','hybrid-kicker'),el('h3',nextPlan?nextPlan.title:'Recupera y prepara la siguiente sesión'),el('p',nextPlan?nextPlan.day+' · '+(nextPlan.duration||'Abre la sesión para ver los bloques'):'El plan se revisa con las actividades que vayas registrando.'));
 const go=el('button','Ver mi plan →');go.type='button';go.onclick=()=>{navTo('training');document.getElementById('training-view-plan')?.click()};if(nextPlan){action.classList.add(enduranceDiscipline(nextPlan));const preview=el('div',null,'next-workout-preview');preview.innerHTML=enduranceChart(nextPlan);action.append(preview);}action.append(go);hub.append(action);
 if(active){
  const path=el('section',null,'project-journey');path.append(el('div','TU RECORRIDO','hybrid-kicker'),el('h3','Semanas conectadas contigo'));
  const phases=el('div',null,'project-phase-track');for(const [code,label]of [['base','Base'],['specific','Transiciones'],['taper','Afinar'],['race','Duatlón']])phases.append(el('span',label,server?.program_phase===code?'active':''));path.append(phases);
  const content=el('div',null,'project-week-list');content.textContent='Preparando tu recorrido…';content.setAttribute('aria-live','polite');path.append(content);hub.append(path);
  const labels={Run:'🏃 Carrera',Ride:'🚴 Bici','Weight Training':'🏋️ Fuerza',Workout:'Actividad'};
  const statuses={recorded:'Registrado',partial:'Registro parcial',unrecorded:'Sin registro',rest:'Descanso',today:'Hoy',upcoming:'Previsto'};
  fetch('/api/training/program').then(async res=>{const data=await res.json();if(!res.ok)throw Error(data.error||'No se pudo cargar');if(!hub.isConnected)return;content.replaceChildren();let visible=0;const more=el('details',null,'project-later');more.append(el('summary','Ver el resto del recorrido'));for(const week of data.weeks.filter(w=>w.week<=raceDate)){const ev=week.evidence||{},current=ev.status==='current';if(current)week.plans=Object.fromEntries(plans.map(p=>[p.key,p]));const d=el('details',null,'project-week-card '+(current?'is-current':''));const past=ev.status==='past',sessions=ev.sessions||0,days=ev.active_days||0;
   const targets=Object.values(week.plans).filter(p=>p.sports?.length);
   const covered=targets.filter(p=>p.evidence_status==='recorded').length;
   const complete=targets.length>0&&covered===targets.length;
   if(past)d.classList.add(complete?'week-done':sessions?'week-active':'week-empty');
   const badge=current?'AHORA':!past?'PRÓXIMO PASO':complete?'✓ SEMANA CUBIERTA':sessions?'✓ SEMANA ENTRENADA':'SIN REGISTROS';
   const stats=sessions+(sessions===1?' sesión':' sesiones')+' · '+days+(days===1?' día activo':' días activos');
   const sum=el('summary');sum.append(el('span',badge,'hybrid-kicker'),el('strong','Semana del '+dateLabel(week.week)),el('span',week.week_focus||week.phase_label||'Plan orientativo','project-week-phase'),el('small',ev.status==='future'?'Propuesta · se revisa con tu actividad':stats+(past&&targets.length?' · '+covered+'/'+targets.length+' días con los deportes previstos':'')));
   const strip=el('div',null,'week-ribbon');for(const entry of Object.values(week.plans)){const mark=el('span',entry.day.slice(0,3),enduranceDiscipline(entry));mark.title=entry.title;
    if(past&&entry.actual?.length){mark.textContent+=' ✓';mark.title+=' · Actividad registrada';mark.classList.add('logged-day')}
    strip.append(mark)}sum.append(strip);d.append(sum);const mix=el('div',null,'project-week-mix');for(const [sport,icon]of [['Run','🏃'],['Ride','🚴']])mix.append(el('span',icon+' '+Object.values(week.plans).filter(p=>p.sports?.includes(sport)).length+' sesiones'));d.append(mix);
   const explanation=ev.status==='future'?(week.basis?.adaptation_reason||'Se ajustará con tus próximos registros.'):ev.status==='past'?'Semana cerrada · plan y registros finales.':'Plan de referencia de esta semana. Tus ajustes diarios están en Entrenamiento.';if(ev.status!=='current')d.append(el('p',explanation));
   const daysGrid=el('div',null,'hybrid-preview-days');if(current)d.open=true;for(const raw of Object.values(week.plans)){const p=enduranceOnlyPlan(raw);const day=el('details',null,'project-session '+enduranceDiscipline(p));const row=el('summary');row.append(el('b',p.day.slice(0,3)+' '+Number(p.key.slice(-2))),el('span',p.title),el('small',(p.duration||'')+(ev.status==='past'?' · '+(statuses[p.evidence_status]||'Sin registro'):'')));day.append(row);const preview=el('div',null,'project-chart-preview');preview.innerHTML=enduranceChart(p)||'<div class="project-rest-preview">'+(enduranceDiscipline(p)==='race'?'🏁 4 · 20 · 4 km':p.groups?.length?'Ver bloques':'☾')+'</div>';row.append(preview);
    if(ev.status==='past'&&p.actual?.length)day.append(el('p','Registrado: '+p.actual.map(a=>labels[a.sport]||a.sport).join(' + '),'project-recorded'));
    if(p.manual)day.append(el('small','Ajustado por ti · se conserva'));
    const edit=el('button',ev.status==='future'?'Editar este día':'Ajustar en Entrenamiento');edit.type='button';edit.onclick=()=>{if(ev.status==='future'){openWorkoutEditor(p,Object.values(week.plans));}else{navTo('training');document.getElementById('training-view-plan')?.click()}};const bike=el('button','＋ Bici guiada');bike.type='button';bike.onclick=()=>openGuidedBike(p,Object.values(week.plans));const actions=el('div',null,'project-session-actions');actions.append(edit);day.append(actions);day.append(el('p',p.purpose));for(const g of p.groups||[]){day.append(el('h4',g.title));const ul=el('ul');for(const [name,dose]of g.items||[])ul.append(el('li',name+' — '+dose));day.append(ul);}daysGrid.append(day);}d.append(daysGrid);
   if(visible<3||current){content.append(d);visible++;}else more.append(d);
  }if(more.children.length>1)content.append(more);}).catch(e=>{content.textContent='No hemos podido cargar el recorrido. Vuelve a abrir Mi proyecto con conexión.';});
 }

 settings.onclick=()=>{
  const dialog=el('dialog',null,'hybrid-settings'),form=el('form');dialog.append(form);form.append(el('h2','Tu preparación, a tu medida'),el('p','Guardaremos estos objetivos en tu cuenta. Los días pasados y tus cambios manuales se mantienen.'));
  const field=(title,type,value)=>{const label=el('label',title),input=el('input');input.type=type;input.value=value||'';label.append(input);form.append(label);return input;};
  const start=field('Inicio del programa','date',goals.hybrid?.start||today),race=field('Duatlón Sprint','date',goals.date||'2027-02-07');
  const endDate=new Date(today+'T12:00:00');endDate.setDate(endDate.getDate()+13);const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const indoor=field('Solo bici de gimnasio hasta','date',goals.hybrid?.indoor_until||iso(endDate)),half=field('Media maratón · opcional','date',goals.hybrid?.half_date||'');
  const blocked=field('Sin entrenar · fechas AAAA-MM-DD separadas por comas','text',(goals.hybrid?.unavailable||[]).join(', '));
  const vacation=field('Vacaciones · fechas AAAA-MM-DD separadas por comas','text',(goals.hybrid?.holidays||[]).join(', '));
  form.append(el('h3','Valdebebas · 7 feb 2027'));
  const easy=field('Rodaje conversacional · min/km','text',vb?.easy),reps=field('Media de 5 × 3 min · min/km','text',vb?.reps);
  for(const x of [easy,reps])x.pattern='([2-9]|10):[0-5][0-9]';
  form.append(el('small','Completa ambos ritmos para activar el plan del circuito. Déjalos vacíos para volver al plan general.'));
  const dates=input=>[...new Set(input.value.split(/[,;\s]+/).filter(Boolean))];
  form.append(el('small','Con bici disponible, salidas los viernes por la tarde, fines de semana y vacaciones.'));
  const status=el('p');status.setAttribute('role','status');form.append(status);const buttons=el('div',null,'hybrid-chips'),save=el('button','Guardar y adaptar'),cancel=el('button','Cancelar');save.type='submit';cancel.type='button';cancel.onclick=()=>{dialog.close();dialog.remove();};buttons.append(save,cancel);form.append(buttons);
  form.onsubmit=async e=>{e.preventDefault();if(!start.value||!race.value||!indoor.value||race.value<start.value||(half.value&&half.value<=race.value)){status.textContent='Revisa las fechas: el duatlón debe ir después del inicio y la media después del duatlón.';return;}if([...dates(blocked),...dates(vacation)].some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().slice(0,10)!==x)){status.textContent='Revisa las fechas. Usa AAAA-MM-DD.';return;}if(Boolean(easy.value)!==Boolean(reps.value)){status.textContent='Completa ambos ritmos o borra los dos.';return;}save.disabled=true;try{const merged={...goals,name:'Duatlón Sprint',date:race.value,hybrid:{...goals.hybrid,valdebebas:race.value==="2027-02-07"&&easy.value?{easy:easy.value,reps:reps.value}:null,calendar_enabled:true,unavailable:dates(blocked),holidays:dates(vacation),enabled:true,start:start.value,indoor_until:indoor.value,half_date:half.value||null,race_km:[4,20,4],half_target_sec_km:300,half_aspiration_sec_km:[280,290],strength_priority:true}};localStorage.setItem('athleteGoalsV1',JSON.stringify(merged));if(localStorage.getItem('athleteTrainingLongRideDayV1')===null)localStorage.setItem('athleteTrainingLongRideDayV1','6');await window.flushAthleteStateSync();await loadTrainingServerPlan();dialog.close();dialog.remove();}catch(e){status.textContent='No se ha podido confirmar el guardado. Reintenta con conexión.';save.disabled=false;}};
  document.body.append(dialog);dialog.showModal();dialog.addEventListener('cancel',()=>dialog.remove());
 };
}
if(typeof module!=='undefined')module.exports={trainingAdherence};

function interpretTrainingComment(text){
 const value=String(text||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 if(/(?<!sin )(?<!no tengo )dolor|molestia/.test(value))return {signal:'pain',label:'Posible dolor o molestia. Si sigue presente, confirma «Dolor o molestia» debajo; no aumentar intensidad.'};
 if(/agotad|fatiga|agujetas|muy cansad/.test(value))return {signal:'fatigue',label:'He detectado posible fatiga. Confirma «Fatiga o agujetas» para reducir el siguiente esfuerzo.'};
 if(/pierna|sentadilla|prensa|peso muerto/.test(value))return {signal:'legs',label:'Parece trabajo de pierna. Confírmalo debajo para proteger la siguiente carrera.'};
 return {signal:'',label:'Descripción guardable como contexto. Usa sensación, esfuerzo y señal para indicar cómo ajustar el plan.'};
}
function guidedBikeDraft(plan,minutes){
 const next=JSON.parse(JSON.stringify(plan));next.groups=next.groups||[];
 if(next.sports?.includes('Ride'))return next;
 next.groups.push({title:'Bici fácil · complemento',items:[['Calentamiento','5 min muy suaves'],['Pedaleo',`${minutes-10} min · esfuerzo 2–3/10 · conversación cómoda`],['Vuelta a la calma','5 min suaves'],['Cuándo acortar','Si aumenta la fatiga o aparecen molestias, termina el bloque.']]});
 next.sports=[...new Set([...(next.sports||[]),'Ride'])];next.title=(next.sports.length===1?'':next.title+' + ')+'bici fácil';next.duration=(plan.sports?.length?(plan.duration||'Bloque previo')+' + ':'')+minutes+' min bici';next.purpose=(plan.purpose||'')+' Bici añadida como complemento suave, sin series. No compenses sesiones perdidas.';return next;
}
function openGuidedBike(plan,weekPlans){
 if(!plan)return;
 const dialog=document.createElement('dialog');dialog.className='guided-session-dialog';
 dialog.innerHTML='<h2>Añadir bici con sentido</h2><p>Un complemento suave. Con pierna o carrera el mismo día, empieza por la opción corta y valora cómo te encuentras.</p><div class="guided-choices"><button data-min="15">15 min<small>Soltar piernas · esfuerzo 2/10</small></button><button data-min="20">20 min<small>Complemento fácil · esfuerzo 2–3/10</small></button><button data-min="30">30 min<small>Base suave · solo si llegas recuperado</small></button></div><p>Si tienes dolor, no añadas carga. Revisarás los bloques antes de guardar.</p><button data-cancel>Cancelar</button>';
 document.body.append(dialog);dialog.querySelector('[data-cancel]').onclick=()=>{dialog.close();dialog.remove()};dialog.addEventListener('cancel',()=>dialog.remove());
 dialog.querySelectorAll('[data-min]').forEach(b=>b.onclick=()=>{const draft=guidedBikeDraft(plan,Number(b.dataset.min));dialog.close();dialog.remove();openWorkoutEditor(draft,weekPlans)});dialog.showModal();
}
if(typeof module!=='undefined')Object.assign(module.exports,{interpretTrainingComment,guidedBikeDraft});

/* Endurance studio: one selected day, one prescription, shared with the project. */
function enduranceSegments(plan){
 if(plan.segments?.length)return plan.segments;
 const result=[];
 for(const group of plan.groups||[]){
  for(const [label,dose] of group.items||[]){
   const text=String(dose).trim();
   const m=text.match(/^(?:(\d+)\s*[×x]\s*)?(\d+(?:[.,]\d+)?)\s*(min(?:utos?)?|s|seg(?:undos?)?)\b/i);
   if(!m){if(/\b(?:min(?:utos?)?|seg(?:undos?)?)\b|\d+\s*[×x]/i.test(text))return [];continue;}
   if(/\d+(?:[.,]\d+)?\s*(?:min(?:utos?)?|seg(?:undos?)?|s)\b/i.test(text.slice(m[0].length)))return [];
   const r=text.match(/(?:esfuerzo|RPE)\s*(\d+)(?:[–-](\d+))?\s*\/10/i),pace=text.match(/(\d:[0-5]\d)\s*\/km/i);
   const easy=/suave|cómodo|calent|prepar|soltar/i.test(label+' '+text);
   if(!r&&!pace&&!easy)return [];
   const count=Number(m[1]||1),minutes=Number(m[2].replace(',','.'))*(m[3].toLowerCase().startsWith('min')?1:1/60);
   if(count>100||minutes<=0)return [];
   for(let i=0;i<count;i++)result.push({label:count>1?label+' '+(i+1):label,minutes,effort:r?Number(r[1]):pace?7:2,...(pace?{pace:pace[1]}:{})});
  }
 }
 return result;
}
function workoutGraphAfterEdit(original,next){
 const normalized=p=>JSON.stringify((p.groups||[]).map(g=>(g.items||[]).filter(x=>String(x[0]).trim()).map(x=>x.map(v=>String(v).trim()))));
 const same=normalized(original)===normalized(next)&&JSON.stringify(original.sports||[])===JSON.stringify(next.sports||[]);
 return same?enduranceSegments(original):enduranceSegments({...next,segments:[]});
}
function enduranceTime(minutes){const seconds=Math.round(Number(minutes)*60),m=Math.floor(seconds/60),s=seconds%60;return m+' min'+(s?' '+s+' s':'');}
function enduranceChart(plan){
 const seg=enduranceSegments(plan).filter(s=>Number.isFinite(s.minutes)&&s.minutes>0&&Number.isFinite(s.effort));
 if(!seg.length)return '';
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const total=seg.reduce((n,s)=>n+s.minutes,0);let x=0;
 return `<figure class="endurance-chart"><svg viewBox="0 0 720 160" role="img" aria-label="${esc(seg.map(s=>s.label+': '+s.minutes+' minutos, '+(s.pace?s.pace+' por kilómetro':'esfuerzo '+s.effort+' de 10')).join('; '))}"><path d="M0 140H720 M0 90H720 M0 40H720" stroke="currentColor" opacity=".1"/>${seg.map(s=>{const width=s.minutes/total*720,left=x;x+=width;const h=20+s.effort*11;return `<rect x="${left+1}" y="${140-h}" width="${Math.max(1,width-2)}" height="${h}" rx="4" fill="${s.effort>=6?'#ff527b':s.effort>=3?'#49cdb9':'#477780'}"><title>${esc(s.label)} · ${s.minutes} min${s.pace?' · '+esc(s.pace)+'/km':''}</title></rect>${s.pace?`<text x="${left+width/2}" y="${130-h}" text-anchor="middle" fill="#e7f2ef" font-size="11">${esc(s.pace)}</text>`:''}`}).join('')}</svg><figcaption><span>0 min</span><span>Altura: esfuerzo · ancho: duración</span><span>${enduranceTime(total)}</span></figcaption></figure>`;
}
function saturdayIntervals(plan){
 const segments=[{label:'Calentamiento',minutes:10,effort:2}];
 for(let i=0;i<3;i++){segments.push({label:'Progresivo',minutes:.25,effort:6},{label:'Suave',minutes:.75,effort:2});}
 ['4:30','4:25','4:20','4:20','4:20'].forEach((pace,i)=>{segments.push({label:'Serie '+(i+1),minutes:3,effort:8,pace});if(i<4)segments.push({label:'Recuperación',minutes:2,effort:2});});
 segments.push({label:'Vuelta a la calma',minutes:7,effort:2});
 return {...plan,title:'5 × 3 min · propuesta personal',sports:['Run'],type:'run',duration:'43 min',planned_minutes:43,segments,exercises:[],groups:[{title:'Series · propuesta personal',items:segments.map(s=>[s.label,`${s.minutes} min · ${s.pace?s.pace+'/km':'esfuerzo '+s.effort+'/10'}`])}],purpose:'Ritmos elegidos por ti, no estimados por la app. Calentamiento y recuperaciones propuestos. No fuerces las últimas series si no mantienes técnica o llegas cargado.',tags:[]};
}
function enduranceDialog(title,content,onSave){
 const d=document.createElement('dialog');d.className='endurance-dialog';d.innerHTML=`<form><header><h2>${title}</h2><button type="button" data-close aria-label="Cerrar">×</button></header>${content}<p role="status"></p><footer><button type="submit">Guardar y revisar plan</button></footer></form>`;document.body.append(d);d.querySelector('[data-close]').onclick=()=>{d.close();d.remove()};d.addEventListener('cancel',()=>d.remove());
 d.querySelector('form').onsubmit=async e=>{e.preventDefault();const button=d.querySelector('[type=submit]');button.disabled=true;try{await onSave(new FormData(e.target));await window.flushAthleteStateSync();d.close();d.remove();await loadTrainingServerPlan();renderTrainingDashboard();}catch{d.querySelector('[role=status]').textContent='Guardado localmente; falta confirmar la sincronización. Reintenta con conexión.';button.disabled=false;}};d.showModal();return d;
}
function reviewSignal(text){
 const clean=String(text||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(?:sin|no (?:tengo|tuve|siento|he tenido|estoy|me siento)) (?:nada de |muy )?(?:dolor(?:es)?|molestias?|agujetas|fatiga|cansad[oa]|cargad[oa])/g,'');
 if(/\b(dolor|molestia|me duele|me dolia)/.test(clean))return 'pain';
 if(/agujetas|cargad[oa]|agotad|fatiga|cansad|sin fuerzas|me costo mucho|piernas pesadas/.test(clean))return 'fatigue';
 if(/con margen|muy bien|comodo|comoda|buenas sensaciones/.test(clean))return 'good';
 return '';
}
function sessionFeedback(plan,rows,n){
 const sports=plan.sports||[], hits=rows.filter(a=>sports.includes(a.sport));
 const minutes=Math.round(hits.reduce((t,a)=>t+Number(a.moving_s||a.elapsed_s||0),0)/60);
 const target=Math.round(enduranceSegments(plan).reduce((t,x)=>t+Number(x.minutes),0)||Number(plan.planned_minutes)||0);
 const missing=sports.filter(s=>!hits.some(a=>a.sport===s));
 const signal=n.training_signal||reviewSignal(n.description);
 const summary=hits.length?(minutes?minutes+' min'+(target?' de '+target+' previstos':''):'Actividad registrada')+(missing.length?' · falta registro de '+(missing.includes('Ride')?'bici':'carrera'):''):rows.length?'Actividad distinta del plan':'Sin registro de actividad';
 const advice=signal==='pain'?'Evita la intensidad si persiste la molestia.':signal==='fatigue'||Number(n.effort)>=8?'Prioriza recuperar. Mantén suave el próximo esfuerzo.':n.outcome==='skipped'?'Retoma el plan sin acumular lo pendiente.':missing.length&&hits.length?'Revisa el segundo bloque antes de darlo por completo.':n.outcome==='partial'||(minutes&&target&&minutes<target*.8)?'Sesión más corta o modificada. No hace falta recuperar minutos.':minutes&&target&&minutes>target*1.2?'Más volumen del previsto. Evita añadir carga extra.':hits.length&&signal==='good'?'Buenas sensaciones. Mantén la progresión prevista.':hits.length?'Compara el esfuerzo con los bloques antes de subir el ritmo.':'Al sincronizar, podrás comparar tu sesión con el plan.';
 return {summary,advice,signal};
}
function feedbackCard(plan,rows,n,esc){
 if(!n)return '';
 const {summary,advice,signal}=sessionFeedback(plan,rows,n);
 const tags=[{followed:'Completada',partial:'Modificada',skipped:'No realizada'}[n.outcome],{good:'Con margen',fatigue:'Fatiga',pain:'Molestia'}[signal],n.effort&&'Esfuerzo '+n.effort+'/10'].filter(Boolean);
 return '<aside class="session-verdict"><header>'+tags.map(t=>'<span>'+esc(t)+'</span>').join('')+'</header><b>'+esc(summary)+'</b><p>'+esc(advice)+'</p>'+(n.description?'<details><summary>Mi nota</summary><p>'+esc(n.description)+'</p></details>':'')+'</aside>';
}
if(typeof module!=='undefined')Object.assign(module.exports,{sessionFeedback,reviewSignal});
function reviewEnduranceDay(plan,activities,today){
 const rows=activities.filter(a=>String(a.date).slice(0,10)===plan.key);
 const notes=JSON.parse(localStorage.getItem('athleteActivityNotes')||'{}'),saved=notes['plan:'+plan.key]||{};
 const d=enduranceDialog('Sensaciones · '+plan.day,`<label>Sesión<select name="outcome"><option value="">Solo anotar sensaciones</option>${plan.key<=today?'<option value="followed">Completada</option><option value="partial">Parcial o modificada</option><option value="skipped">No realizada</option>':''}</select></label><label>Cómo te encuentras<select name="signal"><option value="">Según mi comentario</option><option value="good">Bien, con margen</option><option value="fatigue">Cansancio o agujetas</option><option value="pain">Dolor o molestia</option></select></label><label>Esfuerzo · 1 a 10 (opcional)<input name="effort" type="number" min="1" max="10"></label><label>Mi nota<textarea name="description" maxlength="3000" placeholder="¿Cómo te has sentido?"></textarea></label><div class="session-verdict" aria-live="polite"></div>`,async f=>{
 const outcome=f.get('outcome'),description=f.get('description').trim(),signal=f.get('signal')||reviewSignal(description);
 notes['plan:'+plan.key]={...saved,outcome,training_signal:signal,automatic:!f.get('signal'),feeling:signal==='good'?'good':signal?'bad':'',effort:f.get('effort'),description,date:plan.key,reviewed:!!outcome};
 localStorage.setItem('athleteActivityNotes',JSON.stringify(notes));});
 const form=d.querySelector('form');
 for(const [name,value]of Object.entries({outcome:saved.outcome,signal:saved.automatic?'':saved.training_signal,description:saved.description,effort:saved.effort}))if(value)form.elements[name].value=value;
 form.oninput=()=>{
 const f=Object.fromEntries(new FormData(form));const result=sessionFeedback(plan,rows,{...f,training_signal:f.signal});
 d.querySelector('.session-verdict').textContent=[{pain:'Molestia',fatigue:'Fatiga',good:'Con margen'}[result.signal],result.summary,result.advice].filter(Boolean).join(' · ');
 form.querySelector('[type=submit]').disabled=!(f.description.trim()||f.signal||f.effort||f.outcome);
 };form.oninput();
}
function addStrengthContext(plan,plans){
 enduranceDialog('Tu fuerza, a tu manera',`<label>Trabajo<select name="muscle"><option>Pierna</option><option>Pecho, hombro y tríceps</option><option>Espalda y bíceps</option><option>Fuerza híbrida</option></select></label><label>Estado<select name="state"><option value="planned">Lo tengo previsto</option><option value="done">Ya lo he hecho</option></select></label><label>Minutos<input name="minutes" type="number" min="5" max="180" value="35" required></label><label>Sensación<select name="signal"><option value="good">Normal, con margen</option><option value="fatigue">Piernas cargadas / agujetas</option></select></label><label>Detalles opcionales<textarea name="description" maxlength="1200" placeholder="Ejercicios, series o lo que quieras tener en cuenta"></textarea></label><small>Esto añade contexto al plan. Sincroniza o registra la actividad para que cuente en tus estadísticas.</small>`,async f=>{
 const notes=JSON.parse(localStorage.getItem('athleteActivityNotes')||'{}');notes['strength:'+plan.key]={date:plan.key,muscle:f.get('muscle'),state:f.get('state'),minutes:Number(f.get('minutes')),training_signal:f.get('signal'),description:f.get('description')};localStorage.setItem('athleteActivityNotes',JSON.stringify(notes));
 });
}
function strengthStatus(key,notes,activities){
 const saved=notes['strength:'+key]||{},recorded=activities.some(a=>String(a.date).slice(0,10)===key&&a.sport==='Weight Training');
 const state=recorded?'done':saved.state==='done'?'done':saved.state==='skipped'?'skipped':(saved.state==='planned'||saved.muscle&&saved.state!=='cancelled')?'planned':'';
 return {state,recorded,muscle:saved.muscle||'',label:state==='done'?'Hecha ✓':state==='skipped'?'No hecha':state==='planned'?'Prevista':''};
}
function strengthRecordCard(key,notes,activities){
 const status=strengthStatus(key,notes,activities);
 const rows=activities.filter(a=>String(a.date).slice(0,10)===key&&a.sport==='Weight Training');
 if(!status.state)return '';
 const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const title=status.muscle||(status.state==='skipped'?'Sin fuerza':'Fuerza');
 const label=rows.length?'✓ Hecha · '+(rows.length===1?'actividad registrada':rows.length+' actividades registradas'):status.state==='done'?'✓ Hecha · indicada por ti':status.state==='planned'?'Prevista · indicada por ti':'No hecha · indicado por ti';
 const minutes=Math.round(rows.reduce((n,a)=>n+(Number(a.moving_s)||0),0)/60);
 return `<div class="day-activity strength"><span>🏋️</span><div><b>${escape(title)}</b><small>${label}</small></div>${rows.length?`<strong>${minutes} min</strong>`:''}</div>`;
}
if(typeof module!=='undefined')module.exports.strengthRecordCard=strengthRecordCard;
function workoutPhases(segments){
 const phases=[];
 for(const segment of segments){
  const label=String(segment.label||'').toLowerCase();
  let kind=/calent|prepar/.test(label)?'warm':/vuelta|soltar|terminar|calma/.test(label)?'cool':/progresiv/.test(label)?'activation':segment.pace||segment.effort>=6?'main':'easy';
  const last=phases.at(-1);
  if(kind==='easy'&&/recuper|suave/.test(label)&&['main','activation'].includes(last?.kind))kind=last.kind;
  if(last?.kind===kind)last.segments.push(segment);else phases.push({kind,segments:[segment]});
 }
 return phases;
}
function workoutPhaseCards(segments){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 return '<div class="workout-phases">'+workoutPhases(segments).map((phase,i)=>{
 const title={warm:'Calentamiento',activation:'Activación',main:'Trabajo principal',easy:'Rodaje / pedaleo',cool:'Vuelta a la calma'}[phase.kind];
 const total=phase.segments.reduce((n,x)=>n+x.minutes,0);
 const work=phase.segments.filter(x=>x.pace||x.effort>=6),recovery=phase.segments.filter(x=>!work.includes(x));
 const repeated=work.length>1&&work.every(x=>x.minutes===work[0].minutes);
 const summary=repeated?work.length+' × '+(work[0].minutes<1?Math.round(work[0].minutes*60)+' s':enduranceTime(work[0].minutes)):enduranceTime(total);
 let detail='';
 if(work.length){detail='<div class="phase-targets">'+work.map((x,j)=>'<span><small>'+esc(x.label)+' · '+(x.minutes<1?Math.round(x.minutes*60)+' s':enduranceTime(x.minutes))+'</small><b>'+esc(x.pace?x.pace+'/km':'RPE '+x.effort+'/10')+'</b></span>').join('')+'</div>';if(recovery.length)detail+='<p class="phase-recovery">↻ '+recovery.length+' recuperaciones · '+recovery.map(x=>enduranceTime(x.minutes)+' a esfuerzo '+x.effort+'/10').filter((v,i,a)=>a.indexOf(v)===i).join(' / ')+'</p>';}
 else detail='<div class="phase-easy">'+phase.segments.map(x=>'<span>'+esc(x.label)+'<b>'+esc('Esfuerzo '+x.effort+'/10')+'</b></span>').join('')+'</div>';
 return '<section class="workout-phase '+phase.kind+'"><header><span class="phase-number">'+String(i+1).padStart(2,'0')+'</span><h4>'+title+'</h4><small>'+enduranceTime(total)+'</small></header><strong class="phase-dose">'+summary+'</strong>'+detail+'</section>';
 }).join('')+'</div>';
}
if(typeof module!=='undefined')Object.assign(module.exports,{strengthStatus,workoutPhases});
function renderEnduranceStudio(host,plans,activities,today){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 plans=plans.map(p=>enduranceOnlyPlan(p.completedPrescription?{...p.completedPrescription,completion:p.completion}:p));
 const summary=document.getElementById('training-week-summary');if(summary)summary.textContent='3 carreras · 2 bicis · recuperación antes que completar números.';
 const jump=document.querySelector('.training-jump-today');if(jump)jump.onclick=()=>host.querySelector('[data-day="'+today+'"]')?.click();
 const notes=JSON.parse(localStorage.getItem('athleteActivityNotes')||'{}');
 const selected=host.dataset.selectedDay;let current=plans.find(p=>p.key===selected)||plans.find(p=>p.key===today)||plans[0];
 host.classList.add('endurance-studio');
 const draw=()=>{
 host.dataset.selectedDay=current.key;
 const actual=activities.filter(a=>String(a.date).slice(0,10)===current.key),past=current.key<today,review=notes['plan:'+current.key],strength=notes['strength:'+current.key];
 const due=plans.filter(p=>p.key<=today&&!notes['plan:'+p.key]?.reviewed&&(activities.some(a=>String(a.date).slice(0,10)===p.key)||(p.key<today&&p.sports?.length)));
 host.innerHTML=`<div class="endurance-week-nav" role="group" aria-label="Días de entrenamiento">${plans.map(p=>`<button class="${enduranceDiscipline(p)}" data-day="${p.key}" aria-pressed="${p.key===current.key}"><span>${esc(p.day.slice(0,3))}</span><b>${Number(p.key.slice(-2))}</b><small>${enduranceDiscipline(p)==='race'?'🏁':enduranceDiscipline(p)==='brick'?'🚴 🏃':(p.sports||[]).includes('Run')?'🏃':(p.sports||[]).includes('Ride')?'🚴':'☾'}</small><em>${enduranceDiscipline(p)==='race'?'Duatlón':enduranceDiscipline(p)==='brick'?'Bici + carrera':enduranceDiscipline(p)==='run'?'Carrera':enduranceDiscipline(p)==='ride'?'Bici':p.title==='Ensayo de transición'?'Técnica':'Recuperar'}</em>${strengthStatus(p.key,notes,activities).state?`<span class="day-strength">🏋️ ${strengthStatus(p.key,notes,activities).label}</span>`:''}</button>`).join('')}</div>${due.length?`<button class="endurance-review-prompt" data-pending>¿Cómo fue ${esc(due[0].day.toLowerCase())}? <span>${due.length} ${due.length===1?'revisión':'revisiones'} pendiente${due.length===1?'':'s'} →</span></button>`:''}<article class="endurance-focus ${enduranceDiscipline(current)}"><div class="session-sport-label">${enduranceDiscipline(current)==="race"?"🏁 COMPETICIÓN":enduranceDiscipline(current)==="brick"?"🚴 + 🏃 COMBINADO":enduranceDiscipline(current)==="run"?"🏃 CARRERA":enduranceDiscipline(current)==="ride"?"🚴 CICLISMO":"☾ RECUPERACIÓN"}<span>DUATLÓN SPRINT</span></div><header><div><small>${esc(current.day)} · ${current.completion==='skipped'?'NO REALIZADO':current.completion?'COMPLETADO / REVISADO':past?'PLAN PREVISTO':current.key===today?'HOY':'PRÓXIMA SESIÓN'}</small><h2>${esc(current.title)}</h2></div><strong>${esc(current.duration||'Libre')}</strong></header><h3 class="day-section-title">01 · Tu entrenamiento</h3>${enduranceChart(current)}${current.segments?.length?workoutPhaseCards(current.segments):`<div class="endurance-legacy">${(current.groups||[]).map(g=>`<details><summary>${esc(g.title)}</summary>${g.items.map(x=>`<p><b>${esc(x[0])}</b> ${esc(x[1])}</p>`).join('')}</details>`).join('')||'<p>Espacio para recuperar.</p>'}</div>`}<p class="endurance-observation">${esc(current.purpose)}</p>${current.adaptation?`<small>${esc(current.adaptation)}</small>`:''}<section class="day-adjustments"><h3 class="day-section-title">02 · Ajusta tu día</h3><div class="endurance-actions"><button data-edit><span aria-hidden="true">↔</span>Editar o mover</button><button data-strength><span aria-hidden="true">🏋️</span>Fuerza</button><button data-review><span aria-hidden="true">◉</span>Sensaciones y revisión</button></div></section><section class="day-record"><h3 class="day-section-title">03 · Tu actividad y tu fuerza</h3><div class="day-activity-grid">${actual.filter(a=>a.sport!=='Weight Training').map(a=>`<div class="day-activity ${a.sport==='Weight Training'?'strength':a.sport==='Ride'?'ride':'run'}"><span>${a.sport==='Weight Training'?'🏋️':a.sport==='Ride'?'🚴':'🏃'}</span><div><b>${esc(a.name||a.sport)}</b><small>Actividad registrada</small></div><strong>${Math.round((a.moving_s||0)/60)} min</strong></div>`).join('')}${strengthRecordCard(current.key,notes,activities)}</div>${!actual.length&&!strengthStatus(current.key,notes,activities).state?'<p class="day-empty">Todavía no hay actividades registradas para este día.</p>':''}${feedbackCard(current,actual,review,esc)}</section></article>${false?'<button class="endurance-proposal" data-proposal>Ver tu propuesta del sábado · 5 × 3 min →</button>':''}`;
 host.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{current=plans.find(p=>p.key===b.dataset.day);draw()});
 host.querySelector('[data-strength]').onclick=()=>openStrengthWeek(plans,activities,current.key);
 host.querySelector('[data-edit]').onclick=()=>openWorkoutEditor(current,plans);
 
 host.querySelector('[data-review]')?.addEventListener('click',()=>reviewEnduranceDay(current,activities,today));
 host.querySelector('[data-pending]')?.addEventListener('click',()=>{current=due[0];draw();reviewEnduranceDay(current,activities,today)});
 host.querySelector('[data-proposal]')?.addEventListener('click',()=>{const p=saturdayIntervals(current);const d=enduranceDialog('Tu sesión de 5 × 3 min',enduranceChart(p)+'<p>4:30 · 4:25 · 4:20 · 4:20 · 4:20 /km</p><p>43 min con calentamiento, 3 progresivos y 2 min suaves entre series. Propuesta tuya: comprueba recuperación antes de confirmarla. No se añade otra carrera; sustituye este día.</p>',async()=>{const overrides=JSON.parse(localStorage.getItem('athleteTrainingOverridesV1')||'{}');overrides[p.key]={...p,adjusted:true,reason:'Propuesta confirmada por ti.'};localStorage.setItem('athleteTrainingOverridesV1',JSON.stringify(overrides));});});
 };draw();
}
if(typeof module!=='undefined')Object.assign(module.exports,{enduranceChart,saturdayIntervals});

function enduranceDiscipline(p){if(p.duration==='Competición'||/^Duatlón Sprint/i.test(p.title||''))return 'race';return p.sports?.includes('Run')&&p.sports?.includes('Ride')?'brick':p.sports?.includes('Run')?'run':p.sports?.includes('Ride')?'ride':'rest';}
function enduranceOnlyPlan(plan){
 const p=JSON.parse(JSON.stringify(plan));
 const hasStrength=p.sports?.includes('Weight Training');
 p.sports=(p.sports||[]).filter(s=>s==='Run'||s==='Ride');
 if(hasStrength){
  p.groups=(p.groups||[]).filter(g=>!/pierna|pecho|espalda|bíceps|biceps|tríceps|triceps|hombro|torso|fuerza|gimnasio/i.test(g.title));
  p.title=p.groups.map(g=>g.title).join(' + ')||(p.sports.length?'Sesión de resistencia':'Recuperación');
  p.purpose=p.sports.length?'Sigue los bloques de carrera y bici. La fuerza registrada sigue contando en tu carga.':'La fuerza se organiza por tu cuenta. Este día no tiene carrera ni bici prevista.';
  p.duration=p.groups.length?'Ver bloques':'Libre';
 }
 if(!p.sports.length && p.title!=='Ensayo de transición'){p.segments=[];p.groups=[];p.duration=p.completion?'Sin carga pendiente':'Libre';}
 p.segments=enduranceSegments(p);
 if(p.segments.length)p.duration=enduranceTime(p.segments.reduce((n,s)=>n+s.minutes,0));
 p.type=enduranceDiscipline(p);
 return p;
}
if(typeof module!=='undefined')Object.assign(module.exports,{enduranceOnlyPlan,enduranceSegments,enduranceDiscipline,workoutGraphAfterEdit});

function openStrengthWeek(plans,activities=[],selectedKey){
 const notes=JSON.parse(localStorage.getItem('athleteActivityNotes')||'{}');
 const d=enduranceDialog('Tu fuerza esta semana',`<p>Marca el estado y el tipo. Las sesiones importadas ya aparecen como hechas.</p><div class="strength-week-picker">${plans.map((p,i)=>{const status=strengthStatus(p.key,notes,activities);return `<fieldset class="${p.key===selectedKey?'selected':''}"><legend>${p.day} ${Number(p.key.slice(-2))}${status.recorded?' · ✓ Registrada':''}</legend><label>Estado<select name="state${i}"><option value="">Sin marcar</option><option value="done">✓ Hecha</option><option value="skipped">No hice fuerza</option><option value="planned">Prevista</option></select></label><label>Tipo<select name="strength${i}"><option value="">Elegir tipo</option><option>Pierna</option><option>Pecho, hombro y tríceps</option><option>Espalda y bíceps</option><option>Fuerza híbrida</option><option>Otro</option></select></label>${status.recorded?'<small>Detectada en tus actividades. Completa o corrige el tipo.</small>':''}</fieldset>`}).join('')}</div>`,async f=>{
 plans.forEach((p,i)=>{const key='strength:'+p.key,state=f.get('state'+i),muscle=f.get('strength'+i),recorded=strengthStatus(p.key,notes,activities).recorded;
 if(state||recorded)notes[key]={...notes[key],date:p.key,muscle:state==='skipped'?'':muscle,state:recorded?'done':state,...(state==='skipped'?{training_signal:''}:{})};
 else if(notes[key])notes[key]={...notes[key],state:'cancelled',muscle:'',training_signal:''};
 });localStorage.setItem('athleteActivityNotes',JSON.stringify(notes));});
 plans.forEach((p,i)=>{const status=strengthStatus(p.key,notes,activities);d.querySelector('[name=strength'+i+']').value=status.muscle;const state=d.querySelector('[name=state'+i+']');state.value=status.state;if(status.recorded){state.querySelectorAll('option').forEach(o=>o.disabled=o.value!=='done');}state.onchange=()=>{d.querySelector('[name=strength'+i+']').disabled=state.value==='skipped';};state.onchange();});
 d.querySelector('[type=submit]').textContent='Guardar fuerza';
}
