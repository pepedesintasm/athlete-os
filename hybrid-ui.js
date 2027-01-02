/* Programme navigation and honest sport-level adherence, no invented completion. */
function trainingAdherence(plans,activities,today){
 const seen=new Set(),rows=(activities||[]).filter(a=>{const id=String(a.strava_id||a.id||[a.date,a.sport,a.moving_s,a.distance_km].join('|'));if(seen.has(id)||String(a.date).slice(0,10)>today)return false;seen.add(id);return true;});
 return plans.map(p=>{const actual=rows.filter(a=>String(a.date).slice(0,10)===p.key),sports=[...new Set(p.sports||[])],matched=sports.filter(s=>actual.some(a=>a.sport===s)),missing=sports.filter(s=>!matched.includes(s));return {key:p.key,day:p.day,title:p.title,matched,missing,actual:actual.length,status:actual.length?(missing.length?'Actividad distinta o parcial':'Disciplinas registradas'):p.key>today?'Por llegar':!sports.length?'Descanso previsto':p.key===today?'Pendiente de hoy':'Sin registro',past:p.key<today};});
}
// A generated focus may describe an interval that was moved or replaced.
function projectWeekSummary(week){
 const rows=Object.values(week.plans||{});
 const edited=rows.filter(p=>p.manual||p.adjusted);
 if(!edited.length)return {
  focus:week.week_focus||week.phase_label||'Plan orientativo',
  caption:'Propuesta · se revisa con tu actividad',
  detail:week.basis?.adaptation_reason||'Se ajustará con tus próximos registros.'
 };
 const active=rows.filter(p=>p.sports?.some(s=>s==='Ride'||s==='Run'));
 const brick=active.find(p=>p.sports.includes('Ride')&&p.sports.includes('Run'));
 const focus=brick?.title||(!active.length?'Recuperación':active.length===1?active[0].title:active.length+' días de entrenamiento');
 const full=edited.length===rows.length;
 return {focus:focus||'Plan personalizado',caption:full?'Plan personalizado':edited.length+(edited.length===1?' día personalizado':' días personalizados'),
  detail:full?'Tus cambios se conservan en Entrenamiento.':'Los días personalizados se conservan. El resto se ajusta con tu actividad.'};
}
function renderHybridHub(ctx){
 const {parent,goals,server,activities,today,adaptation}=ctx;
 let plans=ctx.plans.map(p=>enduranceOnlyPlan(p.completedPrescription?{...p.completedPrescription,completion:p.completion}:p));
 raceStyles();plans=raceCoach(plans,activities,JSON.parse(localStorage.getItem('athleteActivityNotes')||'{}'),today).plans;
 parent.querySelector('.training-roadmap')?.remove();
 document.getElementById('training')?.classList.add('has-hybrid-hub');
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const hub=el('section',null,'hybrid-hub');parent.prepend(hub);
 const active=!!goals.hybrid?.enabled;
 const dateLabel=value=>new Date(value+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});
 const raceDate=goals.date||'2027-02-07',days=Math.max(0,Math.ceil((new Date(raceDate+'T12:00:00')-new Date(today+'T12:00:00'))/86400000));
 const hero=el('div',null,'project-race-hero');hero.append(el('span','TU PRÓXIMA META','hybrid-kicker'),el('h3','Duatlón Sprint'));
 const countdown=el('div',null,'project-countdown');countdown.append(el('strong',String(days)),el('span','días · '+dateLabel(raceDate)));hero.append(countdown);
 const vb=raceDate==="2027-02-07"&&goals.hybrid?.valdebebas;
 if(raceDate==="2027-02-07")raceCenter(parent,hub,days,today);
 const route=el('div',null,'project-route');for(const [icon,distance,label]of [['🏃','4 km',vb?'≈70 m ↑ · reserva para subir':'Empieza con control'],['🚴','20 km',vb?'2 vueltas · ≈240 m ↑':'Encuentra tu ritmo'],['🏃','4 km',vb?'≈29 m ↑ · subida km 2,5':'Termina con fuerza']]){const n=el('div');n.append(el('span',icon),el('strong',distance),el('small',label));route.append(n);}hero.append(route);hub.append(hero);
 const adherence=trainingAdherence(plans,activities,today);
 const nextPlan=plans.find(p=>p.key>=today&&!p.completion&&(p.sports||[]).length&&(!adherence.find(d=>d.key===p.key)?.actual||adherence.find(d=>d.key===p.key)?.missing.length));
 const action=el('section',null,'project-next-step');action.append(el('span','TU SIGUIENTE PASO','hybrid-kicker'),el('h3',nextPlan?nextPlan.title:'Recupera y prepara la siguiente sesión'),el('p',nextPlan?nextPlan.day+' · '+(nextPlan.duration||'Abre la sesión para ver los bloques'):'El plan se revisa con las actividades que vayas registrando.'));
 const go=el('button','Ver mi plan →');go.type='button';go.onclick=()=>{navTo('training');document.getElementById('training-view-plan')?.click()};if(nextPlan){action.classList.add(enduranceDiscipline(nextPlan));const preview=el('div',null,'next-workout-preview');preview.innerHTML=enduranceChart(nextPlan);action.append(preview);}action.append(go);hub.append(action);
 const liveWeek=[{week:plans[0]?.key,plans:Object.fromEntries(plans.map(p=>[p.key,p]))}];
 window.reportProgram?.(liveWeek,active);
 if(active){
  const path=el('section',null,'project-journey');path.append(el('div','TU RECORRIDO','hybrid-kicker'),el('h3','Camino a la salida'));
  const phases=el('div',null,'project-phase-track');for(const [code,label]of [['base','Base'],['specific','Transiciones'],['taper','Afinar'],['race','Duatlón']])phases.append(el('span',label,server?.program_phase===code?'active':''));path.append(phases);
  const content=el('div',null,'project-week-list');content.textContent='Preparando tu recorrido…';content.setAttribute('aria-live','polite');path.append(content);hub.append(path);
  const labels={Run:'🏃 Carrera',Ride:'🚴 Bici','Weight Training':'🏋️ Fuerza',Workout:'Actividad'};
  const statuses={recorded:'Registrado',partial:'Registro parcial',unrecorded:'Sin registro',rest:'Descanso',today:'Hoy',upcoming:'Previsto'};
  fetch('/api/training/program').then(async res=>{const data=await res.json();if(!res.ok)throw Error(data.error||'No se pudo cargar');if(!hub.isConnected)return;content.replaceChildren();const style=el('style');style.textContent=`
 #project .project-week-card{border-left:4px solid #6abfdb;margin:14px 0;transition:border-color .2s}
 #project .project-week-card.is-current{border-left-color:#cafa82;background:linear-gradient(120deg,#223928,#111e29)}
 #project .project-week-card:is(.week-active,.week-done){border-left-color:#56dcba}
 #project .project-week-card>summary{cursor:pointer}
 #project .week-ribbon span{display:grid;place-items:center;min-height:34px;font-weight:650}
 #project .project-week-card.week-done{background:linear-gradient(115deg,#12483b,#102c2a);border-color:#50ce9a}
 #project .project-week-card.week-done>summary>.hybrid-kicker{background:#83f2b9;color:#092f24;letter-spacing:.07em;padding:8px 13px;font-weight:800}
 #project .project-week-card.week-active>summary>.hybrid-kicker{color:#92e7cc}
 #project .project-session{transition:background .2s}
 #project .project-session:hover{background:#ffffff0b}
 `;content.append(style);for(const week of data.weeks.filter(w=>w.week<=raceDate)){const ev=week.evidence||{},current=ev.status==='current';if(current)week.plans=Object.fromEntries(plans.map(p=>[p.key,p]));const d=el('details',null,'project-week-card '+(current?'is-current':''));const past=ev.status==='past',sessions=ev.sessions||0,days=ev.active_days||0;
   const targets=Object.values(week.plans).filter(p=>p.sports?.length);
   const covered=targets.filter(p=>p.evidence_status==='recorded').length;
   const complete=targets.length>0&&covered===targets.length;
   if(past)d.classList.add(complete?'week-done':sessions?'week-active':'week-empty');
   const badge=current?'AHORA':!past?'PRÓXIMO PASO':complete?'✓ COMPLETADA':sessions?'ENTRENADA':'SIN REGISTROS';
   const stats=sessions+(sessions===1?' sesión':' sesiones')+' · '+days+(days===1?' día activo':' días activos');
   const summary=projectWeekSummary(week);
   const sum=el('summary');sum.append(el('span',badge,'hybrid-kicker'),el('strong','Semana del '+dateLabel(week.week)),el('span',summary.focus,'project-week-phase'),el('small',ev.status==='future'?summary.caption:stats+(past&&targets.length?' · '+covered+'/'+targets.length+' días con los deportes previstos':'')));
   const strip=el('div',null,'week-ribbon');for(const entry of Object.values(week.plans)){const mark=el('span',entry.day.slice(0,3),enduranceDiscipline(entry));mark.title=entry.title;if(past&&entry.actual?.length)mark.title+=' · Actividad registrada';
    mark.setAttribute('aria-label',entry.day+' · '+mark.title);
    strip.append(mark)}sum.append(strip);d.append(sum);const mix=el('div',null,'project-week-mix');for(const [sport,icon]of [['Run','🏃'],['Ride','🚴']])mix.append(el('span',icon+' '+Object.values(week.plans).filter(p=>p.sports?.includes(sport)).length+' sesiones'));d.append(mix);
   const explanation=ev.status==='future'?summary.detail:ev.status==='past'?'Semana cerrada · plan y registros finales.':'Sincronizado con Entrenamiento.';if(ev.status!=='current')d.append(el('p',explanation));
   const daysGrid=el('div',null,'hybrid-preview-days');d.open=false;for(const raw of Object.values(week.plans)){const p=enduranceOnlyPlan(raw);const day=el('details',null,'project-session '+enduranceDiscipline(p));const row=el('summary');row.append(el('b',p.day.slice(0,3)+' '+Number(p.key.slice(-2))),el('span',p.title),el('small',(p.duration||'')+(ev.status==='past'?' · '+(statuses[p.evidence_status]||'Sin registro'):'')));day.append(row);const preview=el('div',null,'project-chart-preview');preview.innerHTML=enduranceChart(p)||'<div class="project-rest-preview">'+(enduranceDiscipline(p)==='race'?'🏁 4 · 20 · 4 km':p.groups?.length?'Ver bloques':'☾')+'</div>';row.append(preview);
    if(ev.status==='past'&&p.actual?.length)day.append(el('p','Registrado: '+p.actual.map(a=>labels[a.sport]||a.sport).join(' + '),'project-recorded'));
    if(p.manual)day.append(el('small','Ajustado por ti · se conserva'));
    const edit=el('button',ev.status==='future'?'Editar este día':'Ajustar en Entrenamiento');edit.type='button';edit.onclick=()=>{if(ev.status==='future'){openWorkoutEditor(p,Object.values(week.plans));}else{navTo('training');document.getElementById('training-view-plan')?.click()}};const bike=el('button','＋ Bici guiada');bike.type='button';bike.onclick=()=>openGuidedBike(p,Object.values(week.plans));const actions=el('div',null,'project-session-actions');actions.append(edit);day.append(actions);day.append(el('p',p.purpose));for(const g of p.groups||[]){day.append(el('h4',g.title));const ul=el('ul');for(const [name,dose]of g.items||[])ul.append(el('li',name+' — '+dose));day.append(ul);}daysGrid.append(day);}d.append(daysGrid);
   content.append(d);
  }window.reportProgram?.(data.weeks.filter(w=>w.week<=raceDate));}).catch(e=>{if(hub.isConnected)window.reportProgram?.(liveWeek);content.textContent='No hemos podido cargar el recorrido. Vuelve a abrir Mi proyecto con conexión.';});
 }

}
function openProjectSettings(goals){
  const vb=goals.hybrid?.valdebebas;
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'});
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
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
}
if(typeof module!=='undefined')module.exports={trainingAdherence,projectWeekSummary};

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
 const notes=readActivityNotes(),saved=notes['plan:'+plan.key]||{};
 const ratings=effectiveFitnessNotes(activities,notes);
 const sessions=rows.map((row,i)=>{
  const key=activityNoteKey(row),rating=ratings[key]||{};
  const title=esc(activityDisplayName(row))+' · '+esc(sessionDuration(row));
  const controls=['feeling','effort'].map(field=>{
   const select=document.getElementById('activity-'+field).cloneNode(true);
   select.removeAttribute('id');select.name=field+i;
   for(const option of select.options)option.defaultSelected=option.value===String(rating[field]||'');
   return '<label>'+(field==='effort'?'Esfuerzo':'Sensación')+select.outerHTML+'</label>';
  });
  return '<div class="session-rating"><strong>'+title+'</strong>'+controls.join('')+'</div>';
 }).join('');
 const d=enduranceDialog('Sensaciones · '+plan.day,`<label>Sesión<select name="outcome"><option value="">Solo anotar sensaciones</option>${plan.key<=today?'<option value="followed">Completada</option><option value="partial">Parcial o modificada</option><option value="skipped">No realizada</option>':''}</select></label>${sessions}<label>Estado general del día<select name="signal"><option value="">Según mi comentario</option><option value="good">Bien, con margen</option><option value="fatigue">Cansancio o agujetas</option><option value="pain">Dolor o molestia</option></select></label>${rows.length?'':'<label>Esfuerzo · 1 a 10 (opcional)<input name="effort" type="number" min="1" max="10"></label>'}<label>Mi nota<textarea name="description" maxlength="3000" placeholder="Cambios en el plan, descanso, molestias…"></textarea></label><div class="session-verdict" aria-live="polite"></div>`,async f=>{
 const outcome=f.get('outcome'),description=f.get('description').trim(),signal=f.get('signal')||reviewSignal(description);
 const updated=readActivityNotes();
 rows.forEach((row,i)=>{
  const key=activityNoteKey(row),rating=ratings[key]||{};
  const feeling=f.get('feeling'+i),effort=f.get('effort'+i);
  if(feeling!==(rating.feeling||'')||effort!==String(rating.effort||''))setSessionRating(updated,key,feeling,effort);
 });
 if(outcome!==(saved.outcome||'')||description!==(saved.description||'')||f.get('signal')!==(saved.automatic?'':saved.training_signal||'')||(!rows.length&&f.get('effort')!==String(saved.effort||'')))
 updated['plan:'+plan.key]={...saved,outcome,training_signal:signal,automatic:!f.get('signal'),...(rows.length?{}:{feeling:signal==='good'?'good':signal?'bad':'',effort:f.get('effort')}),description,date:plan.key,reviewed:!!outcome};
 localStorage.setItem('athleteActivityNotes',JSON.stringify(updated));recalculateFitnessFromActivities();renderPredictions();});
 const form=d.querySelector('form');
 for(const [name,value]of Object.entries({outcome:saved.outcome,signal:saved.automatic?'':saved.training_signal,description:saved.description,effort:saved.effort}))if(value&&form.elements[name])form.elements[name].value=value;
 form.oninput=()=>{
 const f=Object.fromEntries(new FormData(form));const result=sessionFeedback(plan,rows,{...f,effort:rows.length===1?f.effort0:f.effort,training_signal:f.signal});
 d.querySelector('.session-verdict').textContent=[{pain:'Molestia',fatigue:'Fatiga',good:'Con margen'}[result.signal],result.summary,result.advice].filter(Boolean).join(' · ');
 form.querySelector('[type=submit]').disabled=!(rows.length||f.description.trim()||f.signal||f.effort||f.outcome);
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
function sessionKind(plan,lift){
 const base=enduranceDiscipline(plan);
 return base==='rest' && !plan.unavailable && !plan.segments?.length && !plan.groups?.length &&
  (lift.state==='done'||lift.state==='planned')?'lift':base;
}
if(typeof module!=='undefined')module.exports.sessionKind=sessionKind;

function trainingDayTile(plan,lift,actual,today,selected,esc){
 const kind=sessionKind(plan,lift),labels={run:'Carrera',ride:'Bici',brick:'Bici + carrera',rest:'Descanso',lift:'Fuerza',race:'Duatlón'};
 const names={run:'Run',ride:'Ride',lift:'Weight Training'};
 const icon=kind==='rest'?'<svg viewBox="0 0 24 24"><path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/></svg>':
  kind==='brick'?sportIcons.Ride+sportIcons.Run:kind==='race'?'🏁':sportIcons[names[kind]];
 const active=actual.length>0,force=kind==='lift';
 const aligned=force?lift.recorded:plan.sports?.length&&plan.sports.every(s=>actual.some(a=>a.sport===s));
 const text=kind==='rest'&&plan.title==='Ensayo de transición'?'Técnica':labels[kind];
 const title=force?lift.muscle||text:plan.title;
 const mins=(plan.segments||[]).reduce((n,x)=>n+(Number(x.minutes)||0),0);
 const caption=lift.state?(force?'':'Fuerza · ')+lift.label:mins?Math.round(mins)+' min':active?'Registrada':'';
 return `<button type="button" class="${kind}" data-day="${plan.key}" aria-pressed="${selected}" ${plan.key===today?'aria-current="date"':''} title="${esc(title)}" aria-label="${esc([plan.day,title,caption,active?actual.length+(actual.length===1?' registrada':' registradas'):''].filter(Boolean).join(' · '))}">
  <span>${esc(plan.day.slice(0,3))}</span><b>${Number(plan.key.slice(-2))}</b><small aria-hidden="true">${icon}</small><em>${text}</em>
  <span class="tile-meta ${lift.state?'has-lift':''}" data-short="${lift.state==='done'?'GYM ✓':lift.state==='skipped'?'GYM ×':'GYM'}">${esc(caption)}</span>${active?(aligned?'<i aria-hidden="true">✓</i>':'<i aria-hidden="true" class="partial">•</i>'):''}</button>`;
}

function renderEnduranceStudio(host,plans,activities,today){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 plans=plans.map(p=>enduranceOnlyPlan(p.completedPrescription?{...p.completedPrescription,completion:p.completion}:p));
 const header=document.querySelector('#training .training-week-head');
 const caption=header?.querySelector('.period-kicker');
 if(caption&&plans.length){
  const shortDate=key=>new Date(key+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});
  caption.textContent=shortDate(plans[0].key)+' — '+shortDate(plans.at(-1).key);
 }
 const jump=document.querySelector('.training-jump-today');if(jump)jump.onclick=()=>host.querySelector('[data-day="'+today+'"]')?.click();
 const notes=JSON.parse(localStorage.getItem('athleteActivityNotes')||'{}');
 raceStyles();plans=raceCoach(plans,activities,notes,today).plans;
 const selected=host.dataset.selectedDay;let current=plans.find(p=>p.key===selected)||plans.find(p=>p.key===today)||plans[0];
 host.classList.add('endurance-studio');
 const draw=()=>{
 host.dataset.selectedDay=current.key;
 const actual=activities.filter(a=>String(a.date).slice(0,10)===current.key),past=current.key<today,review=notes['plan:'+current.key],strength=notes['strength:'+current.key];
 const due=plans.filter(p=>p.key<=today&&!notes['plan:'+p.key]?.reviewed&&(activities.some(a=>String(a.date).slice(0,10)===p.key)||(p.key<today&&p.sports?.length)));
 const liftState=strengthStatus(current.key,notes,activities),kind=sessionKind(current,liftState),onlyLift=kind==='lift';
 const label={run:'Carrera',ride:'Ciclismo',brick:'Bici + carrera',race:'Competición',rest:'Recuperación',lift:'Fuerza'}[kind];
 const trainDays=plans.map(p=>trainingDayTile(p,strengthStatus(p.key,notes,activities),activities.filter(a=>String(a.date).slice(0,10)===p.key),today,current.key===p.key,esc)).join('');
 const liftMins=Math.round(actual.filter(a=>a.sport==='Weight Training').reduce((n,a)=>n+(Number(a.moving_s)||Number(a.elapsed_s)||0),0)/60);
 const headline=onlyLift?liftState.muscle||'Fuerza':current.title;
 const duration=onlyLift?(liftMins?liftMins+' min':liftState.label):current.duration||'Libre';
 const cardio=actual.filter(a=>a.sport==='Ride'||a.sport==='Run');
 const planned=(current.segments||[]).reduce((n,x)=>n+(Number(x.minutes)||0),0);
 const recorded=cardio.reduce((n,a)=>n+(Number(a.moving_s||a.elapsed_s)||0),0)/60;
 const comparable=cardio.length&&recorded>0&&planned>0&&current.sports?.length&&current.sports.every(s=>cardio.some(a=>a.sport===s))&&cardio.every(a=>current.sports.includes(a.sport));
 const minutes=n=>Math.round(n)+' min';
 const diff=Math.round(recorded)-Math.round(planned);
 const compare=comparable?`<div class="session-compare"><span>Plan <b>${minutes(planned)}</b></span><span>Registro <b>${minutes(recorded)}</b></span><span>Diferencia <b>${diff>0?'+':''}${minutes(diff)}</b></span></div>`:'';
 const dayDetail=onlyLift?'Sin carrera ni bici programadas.':current.purpose;
 host.innerHTML=`<style>#training .endurance-actions{grid-template-columns:repeat(2,minmax(0,1fr))!important}#training .endurance-actions [data-review]{grid-column:auto!important}
 #training #training-week-summary,#training .training-greeting p{display:none!important}
 #training.active{gap:14px}
 #training .training-greeting,#training .training-view-tabs{margin-block:0}
 #training .training-greeting h1{font-size:clamp(28px,3vw,40px)}
 #training .training-week-head{gap:10px;margin:0 0 16px;align-items:center}
 #training .training-week-head>div:first-child{min-width:145px}
 #training .training-week-head h2{margin:4px 0 0;font-size:23px}
 #training .training-week-head .period-kicker{color:#b4c9ce}
 #training .weekly-lift,#training .training-jump-today{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 14px;border-radius:13px;font-size:13px;font-weight:600;cursor:pointer;margin:0;width:auto}
 #training .weekly-lift{border:1px solid #375a74;background:#153043;color:#bce3ff}
 #training .weekly-lift:hover{border-color:#95cffc}
 #training .weekly-lift b{border-radius:8px;background:#a5dbff20;padding:2px 6px}
 @media(max-width:620px){#training .training-week-head>div:first-child{flex-basis:100%}#training .weekly-lift{flex:1}#training .weekly-lift,#training .training-jump-today{padding:9px;font-size:12px}}
 </style><div class="endurance-week-nav" role="group" aria-label="Días de entrenamiento">${trainDays}</div>${due.length?`<button class="endurance-review-prompt" data-pending>¿Cómo fue ${esc(due[0].day.toLowerCase())}? <span>${due.length} ${due.length===1?'revisión':'revisiones'} pendiente${due.length===1?'':'s'} →</span></button>`:''}<article class="endurance-focus ${kind}"><div class="session-sport-label">${label}<span>${actual.length?`<button type="button" data-open-day="${current.key}">Ver ${actual.length===1?'actividad':actual.length+' actividades'} ↗</button>`:'Duatlón Sprint'}</span></div><header><div><small>${esc(current.day)} · ${current.completion==='skipped'?'NO REALIZADO':current.completion?'COMPLETADO / REVISADO':past?'PLAN PREVISTO':current.key===today?'HOY':'PRÓXIMA SESIÓN'}</small><h2>${esc(headline)}</h2></div><strong>${esc(duration)}</strong></header>${compare}${enduranceChart(current)}${current.segments?.length?workoutPhaseCards(current.segments):`<div class="endurance-legacy">${(current.groups||[]).map(g=>`<details><summary>${esc(g.title)}</summary>${g.items.map(x=>`<p><b>${esc(x[0])}</b> ${esc(x[1])}</p>`).join('')}</details>`).join('')||''}</div>`}<p class="endurance-observation">${esc(dayDetail)}</p>${!onlyLift&&current.adaptation?`<small>${esc(current.adaptation)}</small>`:''}<section class="day-adjustments"><h3 class="day-section-title">Ajusta tu día</h3><div class="endurance-actions"><button data-edit><span aria-hidden="true">↔</span>Editar o mover</button><button data-review><span aria-hidden="true">◉</span>Sensaciones y revisión</button></div></section><section class="day-record"><h3 class="day-section-title">Registro del día</h3><div class="day-activity-grid">${actual.filter(a=>a.sport!=='Weight Training').map(a=>`<div class="day-activity ${a.sport==='Weight Training'?'strength':a.sport==='Ride'?'ride':'run'}"><span>${a.sport==='Weight Training'?'🏋️':a.sport==='Ride'?'🚴':'🏃'}</span><div><b>${esc(a.name||a.sport)}</b><small>Actividad registrada</small></div><strong>${Math.round((a.moving_s||0)/60)} min</strong></div>`).join('')}${strengthRecordCard(current.key,notes,activities)}</div>${!actual.length&&!strengthStatus(current.key,notes,activities).state?'<p class="day-empty">Todavía no hay actividades registradas para este día.</p>':''}${feedbackCard(current,actual,review&&actual.length?{...review,effort:actual.length===1?effectiveFitnessNotes(actual,notes)[activityNoteKey(actual[0])]?.effort:null}:review,esc)}</section></article>${false?'<button class="endurance-proposal" data-proposal>Ver tu propuesta del sábado · 5 × 3 min →</button>':''}`;

 host.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{current=plans.find(p=>p.key===b.dataset.day);draw();host.querySelector('[aria-pressed="true"][data-day]')?.focus({preventScroll:true})});
 if(header){
  let lift=header.querySelector('[data-strength]');
  if(!lift){
   lift=document.createElement('button');lift.type='button';lift.className='weekly-lift';lift.dataset.strength='';
   header.insertBefore(lift,jump?.parentNode===header?jump:null);
  }
  const done=plans.filter(p=>strengthStatus(p.key,notes,activities).state==='done').length;
  lift.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 9v6m4-9v12m12-12v12m4-9v6M6 12h12"/></svg>Fuerza semanal'+(done?' <b>'+done+'</b>':'');
  lift.title=done+(done===1?' día de fuerza completado':' días de fuerza completados');
  lift.onclick=()=>openStrengthWeek(plans,activities,current.key);
 }
 host.querySelector('[data-edit]').onclick=()=>openWorkoutEditor(current,plans);
 
 host.querySelector('[data-review]')?.addEventListener('click',()=>reviewEnduranceDay(current,activities,today));
 host.querySelector('[data-pending]')?.addEventListener('click',()=>{current=due[0];draw();reviewEnduranceDay(current,activities,today)});
 host.querySelector('[data-proposal]')?.addEventListener('click',()=>{const p=saturdayIntervals(current);const d=enduranceDialog('Tu sesión de 5 × 3 min',enduranceChart(p)+'<p>4:30 · 4:25 · 4:20 · 4:20 · 4:20 /km</p><p>43 min con calentamiento, 3 progresivos y 2 min suaves entre series. Propuesta tuya: comprueba recuperación antes de confirmarla. No se añade otra carrera; sustituye este día.</p>',async()=>{const overrides=JSON.parse(localStorage.getItem('athleteTrainingOverridesV1')||'{}');overrides[p.key]={...p,adjusted:true,reason:'Propuesta confirmada por ti.'};localStorage.setItem('athleteTrainingOverridesV1',JSON.stringify(overrides));});});
 };draw();
 if(document.getElementById('overview')?.classList.contains('active'))window.renderProductToday?.(plans,activities,today,notes);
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

// Valdebebas · projected GPX samples [x,y,altitude,distance]. No location service.
const raceTracks=[[[114,205,700,0],[117,192,700,93],[117,180,698,180],[118,163,694,305],[117,146,691,430],[119,144,690,454],[120,140,690,483],[117,136,690,515],[116,136,690,527],[115,133,689,547],[115,131,689,559],[111,116,683,674],[109,108,680,732],[107,102,677,782],[105,97,672,820],[105,93,671,845],[106,90,669,868],[106,88,668,883],[107,86,667,901],[109,84,667,919],[113,81,666,959],[118,77,666,1004],[125,73,665,1061],[136,67,663,1151],[149,58,660,1266],[159,49,660,1367],[163,45,660,1406],[168,39,658,1463],[171,33,656,1512],[176,26,655,1570],[180,21,652,1618],[182,18,651,1647],[185,16,651,1674],[189,15,652,1703],[192,15,654,1725],[197,15,657,1761],[202,16,660,1799],[207,18,662,1839],[215,22,665,1900],[222,26,663,1960],[230,28,664,2021],[235,30,667,2056],[235,31,668,2066],[230,30,665,2102],[221,27,664,2168],[217,25,665,2204],[210,22,665,2256],[206,20,662,2293],[201,18,661,2327],[197,17,659,2357],[193,17,656,2388],[190,17,653,2409],[187,18,651,2435],[183,20,652,2470],[179,24,654,2504],[177,29,657,2542],[171,37,657,2616],[165,44,660,2683],[159,50,660,2748],[155,55,660,2793],[149,59,660,2843],[141,65,661,2920],[134,69,665,2976],[127,74,666,3039],[119,79,667,3104],[114,83,667,3154],[109,87,668,3197],[108,91,670,3232],[107,94,672,3251],[107,98,673,3279],[108,100,676,3297],[113,115,683,3409],[115,122,686,3465],[116,130,687,3521],[117,132,688,3536],[117,134,689,3551],[119,135,689,3563],[121,137,689,3588],[122,139,690,3604],[121,142,690,3627],[120,145,690,3648],[119,146,690,3659],[119,147,691,3669],[119,151,691,3696],[120,163,694,3784],[119,178,698,3889],[119,185,700,3946],[119,190,700,3976],[118,192,700,3996],[118,194,700,4008],[119,194,700,4016]],[[107,159,700,0],[108,161,700,21],[103,163,700,66],[86,167,700,233],[74,169,700,359],[72,168,700,377],[71,167,700,391],[72,156,700,497],[73,142,699,628],[74,127,694,774],[73,120,691,838],[73,115,691,885],[74,113,690,909],[75,111,690,928],[75,111,690,930],[75,110,690,941],[75,110,690,945],[73,108,690,965],[71,107,690,988],[70,101,687,1047],[69,97,686,1086],[68,91,682,1149],[65,82,677,1237],[64,74,670,1312],[66,70,667,1360],[70,66,666,1415],[77,62,665,1489],[93,52,660,1675],[104,42,659,1814],[110,37,660,1891],[119,24,654,2040],[124,18,650,2119],[130,16,654,2176],[136,17,659,2230],[143,20,664,2309],[153,24,663,2415],[164,28,669,2519],[173,28,671,2611],[184,28,667,2719],[199,24,665,2865],[203,23,662,2904],[204,22,661,2918],[204,21,660,2929],[203,21,660,2940],[198,23,664,2992],[188,26,667,3095],[176,27,669,3203],[164,26,668,3319],[153,23,663,3438],[146,20,664,3509],[141,17,661,3564],[133,15,655,3644],[128,16,652,3690],[122,18,650,3749],[116,24,653,3832],[110,34,658,3948],[104,41,659,4034],[93,50,660,4172],[82,56,663,4287],[75,61,664,4365],[66,66,665,4467],[63,71,667,4523],[63,78,672,4585],[65,84,678,4654],[70,106,690,4871],[69,109,690,4901],[68,110,690,4915],[68,112,690,4933],[69,112,690,4935],[70,114,691,4958],[70,114,691,4960],[71,116,691,4978],[72,128,694,5094],[72,138,697,5190],[72,142,699,5235],[69,165,700,5453],[68,167,700,5477],[66,170,700,5514],[67,173,700,5538],[68,174,700,5551],[68,174,700,5552],[70,173,700,5567],[70,173,700,5571],[70,173,700,5573],[71,173,700,5582],[72,173,700,5585],[75,171,700,5622],[95,166,700,5819],[107,162,700,5946],[122,155,700,6103],[139,148,695,6282],[146,146,694,6349],[150,147,694,6387],[157,152,694,6476],[171,163,688,6647],[187,175,682,6834],[208,192,680,7094],[210,194,680,7123],[210,198,680,7164],[211,203,680,7210],[214,204,680,7239],[218,205,680,7278],[220,204,680,7305],[222,202,680,7330],[224,199,680,7365],[231,198,680,7434],[249,198,680,7602],[261,198,680,7721],[270,198,670,7808],[277,198,665,7872],[277,197,665,7884],[276,197,667,7897],[266,197,675,7993],[243,197,680,8216],[228,197,680,8357],[224,196,680,8397],[222,193,680,8437],[219,191,680,8470],[218,191,680,8473],[214,191,680,8515],[214,191,680,8516],[211,192,680,8546],[201,185,680,8661],[190,176,682,8801],[156,149,694,9216],[152,146,694,9263],[149,145,694,9297],[145,145,693,9336],[139,146,695,9392],[126,152,700,9532],[115,158,700,9649],[106,162,700,9746],[98,163,700,9819],[89,166,700,9907],[80,168,700,9996],[76,169,700,10038],[74,169,700,10055],[73,168,700,10072],[71,165,700,10100],[72,160,700,10144],[72,157,700,10174],[72,156,700,10190],[72,154,700,10208],[73,154,700,10214],[73,154,700,10221],[74,153,700,10236],[74,152,700,10245],[74,152,700,10250]],[[73,97,700,0],[74,97,700,7],[79,95,700,37],[87,91,700,93],[94,88,700,145],[105,83,698,218],[111,80,696,260],[118,76,695,311],[125,73,693,358],[130,72,693,392],[132,72,693,409],[138,72,693,444],[140,73,693,460],[143,75,693,483],[147,78,693,510],[195,115,683,895],[214,130,679,1047],[217,133,679,1075],[223,138,680,1126],[228,142,680,1167],[230,143,680,1181],[232,144,680,1191],[233,144,680,1201],[235,143,680,1210],[238,142,680,1231],[242,143,680,1255],[245,143,680,1278],[246,144,680,1286],[249,146,680,1305],[250,147,680,1317],[252,147,680,1331],[255,147,680,1350],[262,148,680,1393],[270,147,680,1444],[320,147,676,1758],[320,148,675,1765],[298,148,680,1901],[288,148,680,1969],[270,148,680,2080],[262,148,680,2134],[253,148,680,2187],[251,148,680,2200],[250,147,680,2211],[249,146,680,2219],[246,144,680,2241],[245,144,680,2248],[241,143,680,2274],[239,143,680,2286],[235,144,680,2309],[234,145,680,2320],[231,145,680,2335],[213,131,679,2479],[203,123,681,2560],[192,114,683,2645],[176,103,687,2772],[169,97,689,2831],[142,76,694,3045],[138,74,693,3076],[133,73,693,3109],[127,73,693,3144],[121,77,695,3189],[113,81,696,3245],[105,84,698,3298],[93,89,700,3379],[76,97,700,3499],[67,101,700,3558],[57,103,700,3624],[45,106,700,3701],[34,108,700,3772],[29,109,700,3809],[25,110,700,3830],[23,109,700,3845],[21,107,700,3860],[20,105,700,3875],[20,102,700,3898],[21,98,700,3924],[21,96,700,3933],[26,97,700,3961],[30,97,700,3986]]];
function raceClock(seconds){
 const t=Math.round(seconds);
 return [Math.floor(t/3600)||null,Math.floor(t/60)%60,t%60].filter(v=>v!==null).map((v,i)=>i?String(v).padStart(2,'0'):v).join(':');
}
function raceSplits([a,b,c,t,u]){return [4*a,t,72000/b,u,4*c]}
function raceCenter(parent,hub,days,today){
 const panel=document.createElement('section'),tabs=document.createElement('div');
 panel.className='rcx';tabs.className='rcx-tabs';
 tabs.innerHTML='<button>Mi preparación</button><button>⚑ Race Center</button>';
 parent.prepend(tabs);parent.append(panel);
 const colors=['#ff86a6','#ffe16f','#64ebcf'],names=['Carrera 1','Bici','Carrera 2','T1','T2'];
 const defaults=[275,34,285,75,60],spec=[[230,360,1],[22,45,.5],[230,360,1],[0,240,5],[0,240,5]];
 const scenarios=[[285,32,300,90,75],defaults,[265,35,275,60,45]];
 let leg=0;
 panel.innerHTML=`<div class="rcx-head"><div><small>SPRINT &nbsp; / &nbsp; 07 FEB 2027</small><h2>Valdebebas</h2></div><b>${days?days+' días':today==='2027-02-07'?'Hoy':'Finalizado'}</b></div>
 <div class="rcx-body"><div><div class="rcx-row">${names.slice(0,3).map((n,i)=>`<button style="--ink:${colors[i]}">${n}<strong>${[4,20,4][i]} km</strong></button>`).join('')}</div>
 <div class="rcx-course"></div></div>
 <div class="rcx-sim"><small>SIMULADOR · INCLUYE T1 Y T2</small><output aria-live="polite"></output><div class="rcx-strip"></div>
 <div class="rcx-presets"><button>Control</button><button>Tu meta</button><button>Ambicioso</button></div>
 ${spec.map(([min,max,step],i)=>`<label style="--ink:${[...colors,'#cab6ff','#cab6ff'][i]}"><span>${names[i]}</span><b></b><input type="range" min="${min}" max="${max}" step="${step}" value="${defaults[i]}"></label>`).join('')}
 <p>Tu meta parte de tus ritmos y velocidad objetivo. T1 y T2 son supuestos editables. La simulación no cambia tu plan.</p></div></div>`;
 const inputs=[...panel.querySelectorAll('input')],presets=[...panel.querySelectorAll('.rcx-presets button')];
 function update(){
  const v=inputs.map(x=>+x.value),parts=raceSplits(v),total=parts.reduce((a,b)=>a+b);
  panel.querySelector('output').textContent=raceClock(total);
  panel.querySelector('.rcx-strip').innerHTML=parts.map((n,i)=>`<i style="width:${100*n/total}%;background:${[colors[0],'#cab6ff',colors[1],'#cab6ff',colors[2]][i]}"></i>`).join('');
  inputs.forEach((x,i)=>{const s=i===1?v[i].toLocaleString('es-ES')+' km/h':raceClock(v[i])+(i<3?' /km':'');
   x.setAttribute('aria-valuetext',s);x.previousElementSibling.textContent=s+(i<3?' · '+raceClock(parts[i*2]):'')});
  presets.forEach((b,i)=>b.setAttribute('aria-pressed',v.every((n,j)=>n===scenarios[i][j])));
 }
 inputs.forEach(x=>x.oninput=update);presets.forEach((b,i)=>b.onclick=()=>{inputs.forEach((x,j)=>x.value=scenarios[i][j]);update()});update();
 const route=panel.querySelector('.rcx-course'),buttons=[...panel.querySelectorAll('.rcx-row button')];
 function course(i){
  leg=i;buttons.forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
  const points=raceTracks[i],length=points.at(-1)[3],path=i===1?points.concat(points.slice(1).map(([x,y,h,d])=>[x,y,h,d+length])):points;
  const max=path.at(-1)[3],low=Math.min(...points.map(p=>p[2])),high=Math.max(...points.map(p=>p[2]));
  route.style.setProperty('--ink',colors[i]);
  route.innerHTML=`<div class="rcx-map"><svg viewBox="0 0 340 220" role="img" aria-label="Trazado de ${names[i]}"><polyline points="${points.map(p=>p.slice(0,2).join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="3"/><circle r="6" fill="white" stroke="#101c29" stroke-width="3"/></svg><b></b></div>
  <svg viewBox="0 0 340 54" width="100%" aria-label="Perfil de altitud"><polygon points="0,54 ${path.map(p=>340*p[3]/max+','+(49-45*(p[2]-low)/(high-low))).join(' ')} 340,54" fill="currentColor" opacity=".35"/><path stroke="white" d="M0 0V54"/></svg>
  <input type="range" aria-label="Explorar recorrido" min="0" max="${max}" value="0">
  <small>GPX · ${(max/1000).toFixed(2)} km · ${low}–${high} m</small>
  <p>${['Sal con control. Desde el km 2,5 mantén el esfuerzo en la subida. En T1, casco antes de coger la bici.','Dos vueltas. Busca un grupo de ritmo sostenible y evita los tirones. Antes de T2, suaviza el desarrollo.','Primeros minutos con zancada corta. Reserva para la subida del km 2,5 al 3,5 y progresa al coronar.'][i]}</p>`;
  const scrub=route.querySelector('input'),dot=route.querySelector('circle');
  scrub.oninput=()=>{const d=+scrub.value,j=Math.max(1,path.findIndex(p=>p[3]>=d)),a=path[j-1],b=path[j],val=k=>a[k]+(b[k]-a[k])*(d-a[3])/(b[3]-a[3]||1);
   dot.setAttribute('cx',val(0));dot.setAttribute('cy',val(1));route.querySelector('path').setAttribute('transform','translate('+340*d/max+' 0)');
   route.querySelector('b').textContent=(i===1?'V'+(d>length?2:1)+' · ':'')+(d/1000).toFixed(2)+' km · '+Math.round(val(2))+' m';
  };scrub.oninput();
 }
 buttons.forEach((b,i)=>b.onclick=()=>course(i));course(leg);
 function switchView(show){parent.dataset.race=show?'yes':'no';hub.style.display=show?'none':'';panel.hidden=!show;[...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',!!i===show))}
 tabs.children[0].onclick=()=>switchView(false);tabs.children[1].onclick=()=>switchView(true);switchView(parent.dataset.race==='yes');
}
function raceCoach(plans,activities,notes,today){
 const recent=activities.filter(a=>a.date&&String(a.date).slice(0,10)<=today).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 const key=a=>[a.date,a.sport,a.distance_km||0,a.moving_s||0].join('|');
 const last=recent.find(a=>['Ride','Run'].includes(a.sport));
 const near=d=>today>=d&&Date.parse(today)-Date.parse(d)<=86400000;
 const signals=[...recent.filter(a=>near(a.date.slice(0,10))).map(a=>notes[key(a)]),...Object.entries(notes).filter(([k])=>/^(plan|strength):/.test(k)&&near(k.split(':')[1])).map(([,n])=>n)].filter(n=>n&& !['skipped','cancelled'].includes(n.state));
 const tired=signals.some(n=>['fatigue','legs','pain'].includes(n.training_signal)||n.feeling==='bad');
 const next=plans.find(p=>p.key>=today&&!p.completion&&!p.unavailable&&p.sports?.some(s=>['Run','Ride'].includes(s)&&!recent.some(a=>a.date.slice(0,10)===p.key&&a.sport===s)));
 const hard=signals.some(n=>Number(n.effort)>=8);
 const change=tired&&next&&Date.parse(next.key)-Date.parse(today)<=86400000&&!next.adjusted&&!next.adaptation?.includes('Personalizado')&&enduranceDiscipline(next)!=='race'&&next.sports.length===1&&next.segments?.some(s=>s.effort>=6);
 if(change){
  const title=next.sports[0]==='Run'?'Rodaje fácil':'Bici suave';
  const segments=next.segments.map(s=>{const x={...s,effort:Math.min(3,s.effort)};delete x.pace;if(s.effort>3)x.label='Suave';return x});
  const easy={...next,title,segments,groups:[{title,items:segments.map(s=>[s.label,enduranceTime(s.minutes)+' suave'])}],purpose:'Por tus sensaciones recientes. Ritmo de conversación. Si hay dolor, descansa.'};
  plans=plans.map(p=>p===next?easy:p);
 }
 return {plans,last,next:plans.find(p=>p.key===next?.key),change,tired,hard,note:last&&notes[key(last)]};
}
if(typeof module!=='undefined')Object.assign(module.exports,{raceCoach,raceSplits,raceClock,raceTracks});
function raceStyles(){
 if(document.getElementById('rcx-style'))return;
 const style=document.createElement('style');style.id='rcx-style';document.head.append(style);
 style.textContent=`
.rcx,.rcx-brief,.rcx-tabs{--ink:#cafa85;color:#f5fbff;margin:0 0 20px;min-width:0;font-variant-numeric:tabular-nums}
.rcx,.rcx-brief{background:radial-gradient(ellipse at 90% 0%,#39335b,transparent 58%),linear-gradient(130deg,#142c34,#101922);border:1px solid #425361;border-radius:26px;padding:clamp(16px,2.4vw,36px)}
.rcx[hidden]{display:none!important}
.rcx-row,.rcx-tabs,.rcx-presets,.rcx-body,.rcx-brief{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.rcx-tabs,.rcx-body{grid-template-columns:repeat(2,minmax(0,1fr))}
.rcx-body{gap:clamp(18px,3vw,48px)}
.rcx-tabs{max-width:440px;background:#0d171e;padding:5px;border-radius:17px}
.rcx button,.rcx-tabs button,.rcx-brief button{background:#ffffff09;color:#bcccd3;border:1px solid #ffffff19;border-radius:13px;font-family:inherit;font-weight:600;font-size:13px;padding:10px 4px;min-height:44px;cursor:pointer}
.rcx button[aria-pressed=true],.rcx-tabs button[aria-pressed=true],.rcx-brief button{color:#10202a;background:var(--ink)}
.rcx strong,.rcx-brief strong{display:block;font-size:18px;line-height:1.3;margin:6px 0;letter-spacing:-.03em}
.rcx small,.rcx-brief small{font-size:10px;font-weight:700;color:var(--ink);letter-spacing:.14em}
.rcx-head,.rcx label{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.rcx-head{margin-bottom:20px}.rcx-head h2{font-size:clamp(32px,4vw,54px);margin:5px 0;letter-spacing:-.055em}
.rcx-head b{padding:10px 16px;border:1px solid #bca9ff66;border-radius:30px;color:#dacfff}
.rcx-map{position:relative;background:linear-gradient(#ffffff08 1px,transparent 1px),linear-gradient(90deg,#ffffff08 1px,transparent 1px),#0b151ecc;background-size:26px 26px;border-radius:18px;margin:12px 0}
.rcx-map b{display:block;text-align:center;padding:0 0 10px;font-size:13px}
.rcx-course svg{display:block;width:100%;color:var(--ink);filter:drop-shadow(0 0 6px color-mix(in srgb,var(--ink) 35%,transparent))}
.rcx input[type=range]{width:100%;min-width:0;padding:0;height:32px;margin:0;accent-color:var(--ink);cursor:pointer}
.rcx label{margin:14px 0 0;font-size:14px;gap:0;color:#e0eaf0}.rcx label b{color:var(--ink)}
.rcx output{display:block;font-size:clamp(48px,5vw,76px);font-weight:750;letter-spacing:-.055em}
.rcx-strip{display:flex;height:7px;overflow:hidden;border-radius:6px;background:#ffffff16;margin:9px 0 16px}
.rcx p,.rcx-brief p,.rcx-brief span{font-size:14px;color:#bdd0d6;line-height:1.5;margin:8px 0 0}
.rcx-brief{grid-template-columns:1fr 1.5fr auto;align-items:center;gap:24px;padding:22px;background:linear-gradient(110deg,#133339,#1b252d 55%,#243327)}
.rcx-brief details{font-size:12px;line-height:1.55;color:#b9c9d4;margin-top:8px}.rcx-brief summary{cursor:pointer;color:#76e3d0}.rcx-brief button{padding:10px 16px}.rcx-brief .rcx-strip{margin-bottom:5px}.rcx-brief>div:first-child small{color:#63e4d3}
@media(max-width:850px){.rcx-body,.rcx-brief{grid-template-columns:minmax(0,1fr)}.rcx-brief{gap:14px;padding:16px}.rcx-sim{border-top:1px solid #ffffff26;padding-top:18px}.rcx button{font-size:12px}.rcx strong{font-size:16px}}
`;
}
