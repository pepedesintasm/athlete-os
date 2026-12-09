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
 const heading=el('div',null,'hybrid-heading');heading.append(el('span','TU PROYECTO HÍBRIDO','hybrid-kicker'),el('h2','Resistencia. Fuerza. Dirección.'));
 const settings=el('button',active?'Ajustar objetivos y disponibilidad':'Configurar mi preparación');settings.type='button';heading.append(settings);hub.append(heading);
 const grid=el('div',null,'hybrid-target-grid');hub.append(grid);
 const main=el('article',null,'hybrid-race');main.append(el('span','PRIORIDAD 01 · '+(goals.date||'2027-02-07'),'hybrid-kicker'),el('h3','Duatlón Sprint'));
 const circuit=el('div',null,'hybrid-circuit');for(const [n,t]of [['5','km carrera'],['20','km bici'],['2,5','km carrera']]){const x=el('div');x.append(el('strong',n),el('span',t));circuit.append(x);}main.append(circuit,el('p',server?.phase_label||'Consolidar tres carreras y practicar las transiciones.'));grid.append(main);
 const second=el('article',null,'hybrid-next');second.append(el('span','DESPUÉS · MEDIA MARATÓN','hybrid-kicker'),el('h3','21,1 km, con base.'),el('p','Sub 5:00/km · aspiración 4:40–4:50/km'),el('small',goals.hybrid?.half_date?'Fecha: '+goals.hybrid.half_date:'Marzo–abril · fecha por confirmar'),el('p','Mantener fuerza y músculo forma parte del objetivo. El ritmo se revisará con entrenamientos recientes.'));grid.append(second);
 const chips=el('div',null,'hybrid-chips');for(const t of ['🏃 3 carreras progresivas','🏋️ 3 fuerzas + 1 opcional','🚴 1–2 bicis',server?.indoor?'Bici indoor este bloque':'Cinta entre semana'])chips.append(el('span',t));hub.append(chips);
 if(active){
  const path=el('details',null,'hybrid-panel');path.append(el('summary','Tu camino hasta el duatlón y después'));const content=el('div');path.append(content);hub.append(path);
  let loaded=false;path.addEventListener('toggle',async()=>{if(!path.open||loaded)return;content.textContent='Cargando las semanas…';try{const res=await fetch('/api/training/program');const data=await res.json();if(!res.ok)throw Error(data.error||'No se pudo cargar');loaded=true;content.replaceChildren(el('p',data.note));for(const week of data.weeks){const d=el('details',null,'hybrid-preview');d.append(el('summary',week.week+' · '+(week.phase_label||'Plan orientativo')));const days=el('div',null,'hybrid-preview-days');for(const p of Object.values(week.plans)){const day=el('details');day.append(el('summary',p.day+' · '+p.title+' · '+p.duration),el('p',p.purpose));for(const g of p.groups||[]){day.append(el('h4',g.title));const ul=el('ul');for(const [name,dose]of g.items||[])ul.append(el('li',name+' — '+dose));day.append(ul);}days.append(day);}d.append(days);content.append(d);}}catch(e){content.textContent=e.message;}});
 }
 const adherence=trainingAdherence(plans,activities,today),past=adherence.filter(d=>d.past&&d.status==='Sin registro');
 const tracking=el('details',null,'hybrid-panel');tracking.open=false;tracking.append(el('summary','Previsto frente a realizado'));tracking.append(el('p','Comparamos disciplinas por fecha. Coincidir no confirma ejercicios, series ni intensidad. Sin registro puede significar que falta sincronizar.'));
 const ledger=el('div',null,'hybrid-ledger');for(const d of adherence){const row=el('div',null,'hybrid-ledger-row');row.append(el('b',d.day),el('span',d.title),el('strong',d.status,d.actual?'has-activity':''));ledger.append(row);}tracking.append(ledger);hub.append(tracking);
 const next=el('div',null,'hybrid-decision');next.append(el('span','QUÉ HACER CON ESTO','hybrid-kicker'),el('h3',adaptation.state==='Asimilar'?'Ahora toca asimilar.':past.length?'Continúa desde hoy.':'Construye continuidad.'));
 next.append(el('p',adaptation.state==='Asimilar'?'Las señales registradas aconsejan bajar dosis. Los cambios concretos aparecen en tus bloques diarios.':past.length?past.length+' día(s) previsto(s) sin actividad registrada. Sincroniza antes de compensar; no apilamos sesiones perdidas.':'La tercera carrera empieza fácil. La calidad alterna series y tempo; el brick sustituye una sesión, no se suma encima.'));
 if(server?.optional_strength){const d=el('details');d.append(el('summary','Tu cuarto gimnasio · opcional'));for(const [n,v]of server.optional_strength.items)d.append(el('p',n+' — '+v));next.append(d);}hub.append(next);
 settings.onclick=()=>{
  const dialog=el('dialog',null,'hybrid-settings'),form=el('form');dialog.append(form);form.append(el('h2','Tu preparación, a tu medida'),el('p','Guardaremos estos objetivos en tu cuenta. Los días pasados y tus cambios manuales se mantienen.'));
  const field=(title,type,value)=>{const label=el('label',title),input=el('input');input.type=type;input.value=value||'';label.append(input);form.append(label);return input;};
  const start=field('Inicio del programa','date',goals.hybrid?.start||today),race=field('Duatlón Sprint','date',goals.date||'2027-02-07');
  const endDate=new Date(today+'T12:00:00');endDate.setDate(endDate.getDate()+13);const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const indoor=field('Solo bici de gimnasio hasta','date',goals.hybrid?.indoor_until||iso(endDate)),half=field('Media maratón · opcional','date',goals.hybrid?.half_date||'');
  form.append(el('p','Horario de referencia: trabajo 9–19 h; cinta entre semana. Tres fuerzas principales y cuarta de torso opcional. 10K de mayo a ~4:45/km: referencia declarada, no prueba de forma actual.'));
  const status=el('p');status.setAttribute('role','status');form.append(status);const buttons=el('div',null,'hybrid-chips'),save=el('button','Guardar y adaptar'),cancel=el('button','Cancelar');save.type='submit';cancel.type='button';cancel.onclick=()=>{dialog.close();dialog.remove();};buttons.append(save,cancel);form.append(buttons);
  form.onsubmit=async e=>{e.preventDefault();if(!start.value||!race.value||!indoor.value||race.value<start.value||(half.value&&half.value<=race.value)){status.textContent='Revisa las fechas: el duatlón debe ir después del inicio y la media después del duatlón.';return;}save.disabled=true;try{const merged={...goals,name:'Duatlón Sprint',date:race.value,hybrid:{enabled:true,start:start.value,indoor_until:indoor.value,half_date:half.value||null,race_km:[5,20,2.5],half_target_sec_km:300,half_aspiration_sec_km:[280,290],strength_priority:true}};localStorage.setItem('athleteGoalsV1',JSON.stringify(merged));if(localStorage.getItem('athleteTrainingLongRideDayV1')===null)localStorage.setItem('athleteTrainingLongRideDayV1','6');await window.flushAthleteStateSync();await loadTrainingServerPlan();dialog.close();dialog.remove();}catch(e){status.textContent='No se ha podido confirmar el guardado. Reintenta con conexión.';save.disabled=false;}};
  document.body.append(dialog);dialog.showModal();dialog.addEventListener('cancel',()=>dialog.remove());
 };
}
if(typeof module!=='undefined')module.exports={trainingAdherence};
