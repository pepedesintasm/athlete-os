/* A focused home screen built only from the signed-in account's real activity data. */
(function () {
  'use strict';
  const el = id => document.getElementById(id);
  const dayKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const number = value => new Intl.NumberFormat('es-ES',{maximumFractionDigits:1}).format(value || 0);
  const dateOf = activity => String(activity.date || '').slice(0,10);
  function renderProductHome() {
    if (!el('product-home')) return;
    const now = new Date(), today = dayKey(now), monday = new Date(now);
    monday.setDate(now.getDate()-((now.getDay()+6)%7)); monday.setHours(0,0,0,0);
    const weekStart = dayKey(monday);
    const all = (DATA.activities || []).filter(a => a.date && dateOf(a) <= today);
    const week = all.filter(a => dateOf(a) >= weekStart);
    const activeDays = new Set(week.map(dateOf));
    el('product-date').textContent = new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long'}).format(now);
    el('product-week-label').textContent = `Semana del ${new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short'}).format(monday)}`;
    el('product-week-count').textContent = activeDays.size;
    el('product-week-ring').style.setProperty('--week-progress',`${activeDays.size/7*100}%`);
    el('product-week-copy').textContent = week.length ? `${week.length} ${week.length===1?'sesión registrada':'sesiones registradas'} esta semana. Cada una suma.` : 'Tu semana está abierta. Elige tu próximo paso.';
    el('product-week-days').innerHTML = ['L','M','X','J','V','S','D'].map((label,i)=>{
      const d=new Date(monday);d.setDate(d.getDate()+i);const key=dayKey(d),count=week.filter(a=>dateOf(a)===key).length;
      return `<span class="product-day ${count?'trained':''} ${key===today?'current':''} ${key>today?'future':''}" title="${esc(d.toLocaleDateString('es-ES',{weekday:'long',day:'numeric'}))}: ${count} sesiones"><span>${label}</span><b>${count?'✓':d.getDate()}</b></span>`;
    }).join('');
    const sports=[['Run','Carrera','km'],['Weight Training','Fuerza','sesiones'],['Ride','Bici','km']];
    el('product-week-sports').innerHTML=sports.map(([sport,label,unit])=>{
      const rows=week.filter(a=>a.sport===sport),value=sport==='Weight Training'?rows.length:rows.reduce((sum,a)=>sum+(Number(a.distance_km)||0),0);
      return `<article class="product-sport-card" style="--sport:${sportColor(sport)}"><div class="product-sport-heading"><span class="product-sport-icon">${sportIcons[sport]||''}</span><span>${label}</span></div><strong>${number(value)}<small>${unit}</small></strong><span class="product-sport-foot">${sport==='Weight Training'?(rows.length?'Fuerza que construyes':'Aún sin sesión registrada'):`${rows.length} ${rows.length===1?'salida registrada':'salidas registradas'}`}</span></article>`;
    }).join('');
    // Use the same rendered plan as the training page, so the home card cannot disagree with it.
    try { renderTrainingDashboard(); } catch (_) { /* History and import remain usable when a plan is unavailable. */ }
    const card=document.querySelector('.training-day-card.today');
    const title=card?.querySelector('.training-day-session-title')?.textContent;
    const duration=card?.querySelector('.training-day-duration')?.textContent;
    const todayRows=week.filter(a=>dateOf(a)===today);
    el('product-today-kicker').textContent = all.length ? (todayRows.length?'TU PLAN · YA HAS SUMADO HOY':'TU PLAN PARA HOY') : 'TU NUEVO PUNTO DE PARTIDA';
    el('product-today-title').textContent = all.length ? title || 'Un paso a tu ritmo.' : 'Empieza por lo que ya has hecho.';
    el('product-today-copy').textContent = all.length ? (card?.classList.contains('rest')?'Recuperar también forma parte del plan. Guarda energía para tu próxima sesión.':'Tienes los ejercicios, los tiempos y cada bloque en tu plan. Ábrelo y céntrate en el siguiente paso.') : 'Conecta Strava o añade una actividad. Aquí verás tu semana, tu constancia y qué toca después.';
    el('product-today-duration').textContent = all.length ? duration || 'Tu semana, organizada' : 'Tu historial · Tus objetivos';
    el('product-today-action').textContent = all.length ? 'Ver la sesión de hoy' : 'Añadir mi primera actividad';
    el('product-today-action').dataset.productGoto = all.length ? 'training':'add';
    el('product-today-icon').innerHTML = all.length ? card?.querySelector('.training-day-sport-icons')?.innerHTML || sportIcons.Run : sportIcons.Run;
    const recent=all.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,3);
    el('product-recent').innerHTML=recent.length?recent.map(a=>{
      const index=DATA.activities.indexOf(a),mins=Math.round((Number(a.moving_s)||Number(a.elapsed_s)||0)/60),detail=a.distance_km?`${number(a.distance_km)} km`:`${mins} min`;
      return `<button class="product-recent-card" type="button" data-product-activity="${index}" style="--sport:${sportColor(a.sport)}"><span class="product-sport-icon">${sportIcons[a.sport]||sportIcons.Workout}</span><span class="product-recent-name"><strong>${esc(activityDisplayName(a))}</strong><small>${esc(new Date(dateOf(a)+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'}))}${a.distance_km&&mins?' · '+mins+' min':''}</small></span><b>${detail}</b><span aria-hidden="true">↗</span></button>`;
    }).join(''):'<div class="product-empty"><span aria-hidden="true">↗</span><strong>Tu historia empieza con una sesión.</strong><p>Añade una actividad o conecta Strava para ver aquí tus entrenamientos.</p><button type="button" data-product-goto="add">Conectar o añadir actividad</button></div>';
    const daysThisYear=new Set(all.filter(a=>dateOf(a).startsWith(String(now.getFullYear()))).map(dateOf));
    el('product-consistency-label').textContent=daysThisYear.size?`${daysThisYear.size} días en movimiento este año`:'Cada día que te mueves deja una marca';
    document.body.dataset.hasActivities=String(all.length>0);
  }
  window.renderProductHome=renderProductHome;
  const originalInit=window.init;
  window.init=function(){originalInit();renderProductHome();};
  const originalNav=window.navTo;
  window.navTo=function(page){
    originalNav(page);
    const names={overview:'Inicio',training:'Tu plan',activities:'Actividades',fitness:'Progreso',week:'Tu semana',predictions:'Predicciones',heart:'Zonas',add:'Añadir actividad'};
    if(names[page])el('crumb').textContent=names[page];
    if(page==='overview')renderProductHome();
    if(page==='fitness')document.querySelectorAll('[data-page="fitness"]').forEach(b=>b.classList.add('active'));
  };
  document.addEventListener('click',event=>{
    const route=event.target.closest('[data-product-goto]');
    if(route){navTo(route.dataset.productGoto);if(route.id==='product-today-action'&&route.dataset.productGoto==='training')requestAnimationFrame(()=>{const card=document.querySelector('.training-day-card.today');if(card){const details=card.querySelector('details');if(details)details.open=true;card.scrollIntoView({behavior:'smooth',block:'center'});}});return;}
    const recent=event.target.closest('[data-product-activity]');
    if(recent){navTo('activities');showActivity(Number(recent.dataset.productActivity));}
  });
})();

// Fixed distance windows use elapsed sample time, including slow recoveries.
// Do not stitch across missing samples, distance resets or GPS jumps.
function measuredRunWindows(a) {
 const data=a.samples||[],last=data.at(-1),result={five:null,ten:null,fast:[]};
 if(data.length<10||!last||Math.abs(last[1]-a.distance_km*1000)>a.distance_km*60)return result;
 let start=0,byTime=0,by5=0,by10=0;
 const candidates=[];
 for(let i=1;i<data.length;i++){
  const [t,d]=data[i],[u,s]=data[i-1],dt=t-u;
  if(![t,d,u,s].every(Number.isFinite)||dt<=0||dt>30||d<s||d-s>8*dt){start=byTime=by5=by10=i;continue}
  function windowAt(j,col,extent){
   const target=data[i][col]-extent;
   if(data[start][col]>target)return [j,null];
   while(j+1<i&&data[j+1][col]<=target)j++;
   const left=data[j],right=data[j+1],f=(target-left[col])/(right[col]-left[col]);
   const other=1-col;
   return [j,data[i][other]-left[other]-f*(right[other]-left[other])];
  }
  let secs,meters;
  [byTime,meters]=windowAt(byTime,0,180);
  if(meters>=360&&meters<=1000)candidates.push({t,pace:180000/meters});
  [by5,secs]=windowAt(by5,1,5000);
  if(secs>=750&&(!result.five||secs<result.five))result.five=secs;
  [by10,secs]=windowAt(by10,1,10000);
  if(secs>=1500&&(!result.ten||secs<result.ten))result.ten=secs;
 }
 for(const v of candidates.sort((a,b)=>a.pace-b.pace)){
  if(v.pace>a.moving_s/a.distance_km*.91)break;
  if(result.fast.every(w=>Math.abs(v.t-w.t)>=210))result.fast.push(v);
  if(result.fast.length===5)break;
 }
 result.fast.sort((a,b)=>a.t-b.t);
 return result;
}
/* Deterministic, inspectable estimates. Missing sensors never become invented values. */
function athletePerformanceModel(activities, now = new Date()) {
 const dayMs=86400000, key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 const week=value=>{const d=new Date(String(value).slice(0,10)+'T12:00:00');if(!Number.isFinite(+d))return null;d.setDate(d.getDate()-(d.getDay()+6)%7);return key(d)};
 const shift=(v,n)=>{const d=new Date(v+'T12:00:00');d.setDate(d.getDate()+n*7);return key(d)};
 const rows=activities.filter(a=>a.date&&String(a.date).slice(0,10)<=key(now));
 const weeks=new Set(rows.map(a=>week(a.date)).filter(Boolean)),current=week(key(now));
 let streak=0,cursor=weeks.has(current)?current:shift(current,-1),best=0;
 while(weeks.has(cursor)){streak++;cursor=shift(cursor,-1)}
 for(const w of [...weeks].sort()){let n=1,c=shift(w,-1);while(weeks.has(c)){n++;c=shift(c,-1)}best=Math.max(best,n)}
 const heart={max_observed:0,by_sport:{},monthly:[]},months=new Map(),paceMonths=new Map();let hrSessions=0,paceSessions=0;
 const paceLabels=['< 4:00','4:00–4:45','4:45–5:30','5:30–6:15','≥ 6:15'];
 const runs=[];
 for(const a of rows){
  const month=a.date.slice(0,7),sport=a.sport||'Other',samples=a.samples||[];let hrSec=0,paceSec=0;const speeds=[],cadences=[];
  heart.max_observed=Math.max(heart.max_observed,Number(a.max_hr)||0);
  for(let i=1;i<samples.length;i++){
   const p=samples[i],prev=samples[i-1],dt=Number(p[0])-Number(prev[0]);if(!Number.isFinite(dt)||dt<=0||dt>120)continue;
   const hr=Number(prev[3]);
   if(hr>=35&&hr<=230){const bpm=Math.round(hr);hrSec+=dt;heart.max_observed=Math.max(heart.max_observed,bpm);const hist=heart.by_sport[sport]||(heart.by_sport[sport]={});hist[bpm]=(hist[bpm]||0)+dt;if(!months.has(month))months.set(month,{month,sports:{}});const mh=months.get(month).sports[sport]||(months.get(month).sports[sport]={});mh[bpm]=(mh[bpm]||0)+dt}
   if(sport==='Run'){
    const speed=Number(prev[5])>0?Number(prev[5]):p[1]!=null&&prev[1]!=null?(Number(p[1])-Number(prev[1]))/dt:0;
    if(speed>=1&&speed<=8){const pace=1000/speed,z=pace<240?0:pace<285?1:pace<330?2:pace<375?3:4; if(!paceMonths.has(month))paceMonths.set(month,[0,0,0,0,0]);paceMonths.get(month)[z]+=dt;paceSec+=dt;speeds.push(speed)}
   }
  }
  for(const p of samples){const c=Number(p[4]);if(c>=45&&c<=220)cadences.push(c)}
  if(hrSec)hrSessions++;if(paceSec)paceSessions++;
  if(sport==='Run'&&a.distance_km>=1&&a.moving_s>=300){
   const pace=a.moving_s/a.distance_km;if(pace<150||pace>900)continue;
   const desc=[a.name,a.description].filter(Boolean).join(' ').toLowerCase(),mean=speeds.length?speeds.reduce((s,v)=>s+v,0)/speeds.length:0,cv=mean?Math.sqrt(speeds.reduce((s,v)=>s+(v-mean)**2,0)/speeds.length)/mean:0;
   const third=Math.floor(speeds.length/3),partMean=v=>v.length?v.reduce((sum,n)=>sum+n,0)/v.length:0,progression=third>=8&&partMean(speeds.slice(-third))>partMean(speeds.slice(0,third))*1.08&&cv<.22;
   const cadenceMean=partMean(cadences),cadenceCv=cadenceMean?Math.sqrt(cadences.reduce((sum,c)=>sum+(c-cadenceMean)**2,0)/cadences.length)/cadenceMean:null;
   const kind=/series|interval|repetici|fartlek|\d\s*[x×]/i.test(desc)?'Series / intervalos':(/progresiv/.test(desc)||progression)?'Progresivo':/tempo|umbral/.test(desc)?'Tempo':cv>.22&&speeds.length>20?'Variable':'Continuo';
   runs.push({a,kind,cv,cadenceCv,effort:Number(a.avg_hr)||null,age:(Date.parse(key(now))-Date.parse(a.date.slice(0,10)))/dayMs,equivalent:a.moving_s*Math.pow(10/a.distance_km,1.06),hr:hrSec>0||Number(a.avg_hr)>0,cadence:Number(a.avg_cadence)>0||samples.some(p=>Number(p[4])>0),sampled:paceSec>0});
  }
 }
 heart.monthly=[...months.values()].sort((a,b)=>a.month.localeCompare(b.month));
 const eligible=runs.filter(r=>r.a.distance_km>=3&&!['Series / intervalos','Variable'].includes(r.kind)&&(!r.a.elapsed_s||r.a.elapsed_s<=r.a.moving_s*1.1));
 const historical10k=eligible.filter(r=>r.a.distance_km>=9.9&&r.a.distance_km<=10.2).sort((a,b)=>a.equivalent-b.equivalent)[0]||null;
 const recent=eligible.filter(r=>r.age<=84),pool=recent.length?recent:eligible;
 const pulses=pool.map(r=>r.effort).filter(n=>n>=60&&n<=220).sort((a,b)=>a-b),effortReference=pulses.length>=4?pulses[Math.floor((pulses.length-1)*.75)]:null;
 // Compare uninterrupted distances, never the sum of fast repetitions.
 const candidates=pool.map(r=>({...r,km:Number(r.a.distance_km),seconds:Math.max(r.a.moving_s,r.a.elapsed_s||0),source:'Sesión completa'}));
 for(const r of runs.filter(x=>x.age<=84)){
  r.windows=measuredRunWindows(r.a);
  if(r.a.elapsed_s>r.a.moving_s*1.1)continue;
  for(const [km,seconds] of [[5,r.windows.five],[10,r.windows.ten]]){
   if(seconds&&r.a.distance_km>km+.05)candidates.push({...r,km,seconds,source:'Tramo continuo'});
  }
 }
 const fresh=candidates.filter(r=>r.age<=84);
 const weighted=(fresh.length?fresh:candidates).map(r=>{
  const equivalent=r.seconds*Math.pow(10/r.km,1.06);
  const penalty=Math.min(1,r.age/84)*.016+Math.max(0,5-r.km)*.006+(r.cadenceCv>.2?.005:0)+(effortReference&&r.effort&&r.effort<effortReference?.004:0);
  return {...r,equivalent,rank:equivalent*(1+penalty)};
 }).sort((a,b)=>a.rank-b.rank);
 const reference=weighted[0]||null;
 const estimate=reference?.equivalent??null;
 const speedSession=runs.filter(r=>r.age<=28&&r.windows?.fast.length>=3).sort((a,b)=>a.age-b.age)[0];
 const recentRuns=runs.filter(r=>r.age<=28),frequency=new Set(recentRuns.map(r=>Math.min(3,Math.floor(r.age/7)))).size;
 const spread=weighted.length>1?Math.min(.12,(Math.max(...weighted.map(r=>r.equivalent))-estimate)/(estimate||1)/2):.12;
 const sensorCoverage=pool.length?pool.filter(r=>r.sampled&&r.hr).length/pool.length:0;
 const uncertainty=Math.max(.05,spread)+(sensorCoverage<.5?.02:0)+(pool.length<3?.06:0)+(recent.length?0:.08)+(frequency<3?.03:0);
 return {historical10k,speedSession,reference,effortReference,sensorCoverage,streak,best,activeThisWeek:weeks.has(current),heart,hrSessions,paceSessions,paceLabels,paceMonths:[...paceMonths].sort((a,b)=>a[0].localeCompare(b[0])),runs,estimate,uncertainty,eligible:pool,frequency,recentRuns,stale:!fresh.length};
}
if(typeof module!=='undefined')module.exports={athletePerformanceModel};

(function(){
 const model=()=>{const notes=readActivityNotes();return athletePerformanceModel((DATA.activities||[]).map((a,sourceIndex)=>({...a,sourceIndex,description:[a.description,notes[activityNoteKey(a)]?.description].filter(Boolean).join(' ')})));};
 const goal=()=>{try{return JSON.parse(localStorage.getItem("athleteGoalsV1")||"null")}catch{return null}};
 const originalMerge=window.mergeLocalActivities;
 window.mergeLocalActivities=function(){originalMerge();DATA.activities.forEach(restoreCachedStravaSamples);DATA.heart_rate=model().heart};
 window.renderWeeklyStreak=function(activities){const m=athletePerformanceModel(activities);document.getElementById('stat-streak').textContent=`${m.streak} semanas`;document.getElementById('streak-foot').textContent=m.activeThisWeek?'Semana actual incluida':'La semana actual sigue abierta';};
 const originalHome=window.renderProductHome;
 let checkingWeeks=false, checkedLog=null;
 function weekEvidence(){try{return JSON.parse(localStorage.getItem('athleteWeeklyStreakV1')||'null')}catch{return null}}
 function summaryStreak(){
  const evidence=weekEvidence(),rows=[...DATA.activities];
  if(Array.isArray(evidence?.weeks))for(const date of evidence.weeks)rows.push({date,sport:'Calendar'});
  return { ...athletePerformanceModel(rows), verified:Array.isArray(evidence?.weeks), checked:evidence?.checked_at };
 }
 async function reconcileWeeks(){
  if(checkingWeeks)return;
  const cache=weekEvidence(),log=localStorage.getItem('athleteStravaSyncLogV1')||'';
  if(checkedLog===log)return;
  if(cache?.checked_at>Date.now()/1000-86400&&cache.syncLog===log)return;
  checkingWeeks=true;checkedLog=log;
  try{const status=await fetch('/api/strava/status').then(r=>r.json());if(!status.connected)return;
   const r=await fetch('/api/strava/weeks');const result=await r.json();if(!r.ok||!Array.isArray(result.weeks))throw Error('No se pudo contrastar la racha');
   localStorage.setItem('athleteWeeklyStreakV1',JSON.stringify({...result,syncLog:log}));await window.flushAthleteStateSync();extraHome();
  }catch(_){/* Keep the measured local streak visible if Strava is unavailable. */}finally{checkingWeeks=false;}
 }
 function extraHome(){
  const root=document.getElementById('product-home');if(!root)return;
  let host=document.getElementById('performance-milestones');if(!host){host=document.createElement('div');host.id='performance-milestones';host.className='performance-milestones';document.querySelector('.product-hero-grid')?.after(host)}
  const m=summaryStreak(),race=goal(),target=race&&/^\d{4}-\d{2}-\d{2}$/.test(race.date)?new Date(race.date+'T12:00:00'):null;
  const today=new Date();today.setHours(12,0,0,0);const days=target?Math.max(0,Math.round((target-today)/86400000)):0;
  const dateLabel=target?target.toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'}):'';
  host.innerHTML=`<article class="milestone-card streak-spotlight"><div class="streak-top"><small>SEMANA A SEMANA</small><span class="streak-flame" aria-hidden="true">🔥</span></div><div class="streak-number">${m.streak}<span>semanas<br>en movimiento</span></div><div class="streak-trail" aria-hidden="true">${Array.from({length:12},(_,i)=>`<i class="${i<Math.min(12,m.streak)?'lit':''}"></i>`).join('')}</div><p>${m.activeThisWeek?'✓ Esta semana ya suma':'Tu próxima sesión mantiene la racha'}</p><details><summary>Cómo se calcula</summary><p>Una actividad por semana, de lunes a domingo. La semana actual no corta la racha mientras esté abierta. ${m.verified?'Calendario contrastado con Strava.':'Calculada con las actividades cargadas; pendiente de contrastar con Strava.'}</p></details></article>${race&&target?`<article class="milestone-card race-goal"><div class="goal-heading"><small>EN EL HORIZONTE</small><span>⚑</span></div><h2>${esc(race.name||'Tu próximo objetivo')}</h2><div class="goal-countdown"><strong>${days}</strong><span>${days?'días para dar el paso':'Es el día'}</span></div><div class="goal-disciplines"><span>🏃 Carrera</span><i>→</i><span>🚴 Bici</span><i>→</i><span>🏃 Carrera</span></div><div class="goal-footer"><time datetime="${esc(race.date)}">${esc(dateLabel)}</time><button data-product-goto="training">Ver mi plan ↗</button></div></article>`:''}`;
  const globe=document.querySelector('.global-journey-card');
  if(globe){host.before(globe);globe.classList.add('home-globe');globe.querySelector('h2').innerHTML='Tu esfuerzo.<br><span>Sin fronteras.</span>';globe.querySelector('.globe-header h3').textContent='Tu mundo en movimiento';renderGlobalJourney();requestAnimationFrame(()=>{enableWorldGlobe();safelyDrawWorldGlobe()});}
  const intro=root.querySelector('.product-intro h1');if(intro)intro.textContent='Todo lo que estás construyendo.';
  const copy=document.getElementById('product-today-copy');if(copy)copy.textContent='Tu sesión, bloque a bloque.';
  reconcileWeeks();
 }

 window.renderProductHome=function(){originalHome();extraHome()};
 const oldInit=window.init;window.init=function(){oldInit();extraHome();renderPaceHistory();if(document.querySelector('#heart.active'))renderOutdoorZones();};
 const oldNav=window.navTo;window.navTo=function(page){oldNav(page);if(page==='overview')extraHome();if(page==='heart'){renderPaceHistory();renderOutdoorZones()}if(page==='predictions')window.renderPredictions();};
 const oldHr=window.drawHrHistory;window.drawHrHistory=function(sport){DATA.heart_rate=model().heart;oldHr(sport);const n=DATA.activities.filter(a=>a.sport===sport&&a.samples?.some(p=>Number(p[3])>0)).length;document.getElementById('hr-zone-note').textContent+=` · ${n} sesiones con muestras. Las sesiones sin sensores no se estiman.`;};
 window.renderPredictions=function(){
  const m=model(),r=m.reference,h=m.historical10k,s=m.speedSession;
  const clock=v=>{const n=Math.round(v);return [Math.floor(n/3600)||null,Math.floor(n/60)%60,n%60].filter(x=>x!==null).map((x,i)=>i?String(x).padStart(2,'0'):x).join(':')};
  const page=document.getElementById('predictions'),host=page.querySelector('.prediction-section');
  page.querySelector('.greeting p').textContent='Elige una distancia para ver tu estimación y las sesiones de referencia.';
  const date=x=>esc(dateLabel(x.a.date.slice(0,10)));
  const latest=m.runs.slice().sort((x,y)=>x.age-y.age)[0];
  const evidence=(label,value,detail,x)=>`<button type="button" class="forecast-source" data-run-index="${x.a.sourceIndex}"><small>${label} ↗</small><strong>${value}</strong><span>${detail} · ${date(x)}</span></button>`;
  const fast=s?.windows.fast||[],mean=fast.length?fast.reduce((n,x)=>n+x.pace,0)/fast.length:0;
  const cfg10=goal()?.hybrid?.athlete||{},pace10=/^[2-9]:[0-5]\d$/.test(cfg10.ten)?Number(cfg10.ten[0])*60+Number(cfg10.ten.slice(2)):300;
  const gap=Math.round(m.estimate)-pace10*10;
  const changes=Number.isFinite(cfg10.trans)?cfg10.trans:120;
  const band=(seconds,u)=>clock(seconds*(1-u))+' – '+clock(seconds*(1+u));
  const km28=m.recentRuns.reduce((n,x)=>n+Number(x.a.distance_km),0);
  const related=m.eligible.filter(x=>x.a.distance_km>=8&&x.age<=42);
  const check=m.stale?'Falta una carrera reciente para actualizar la estimación.':r?.km>=9.9&&r.km<=10.2?'La referencia cubre prácticamente los 10 km.':!related.length?'Un 5 km continuo a esfuerzo de competición ayudaría a afinar el pronóstico.':'La proyección parte de otra distancia. Un 10 km reciente daría una referencia más directa.';
  const cards=[['5 km',5],['Media maratón',21.0975],['Maratón',42.195]];
  const cutoff=new Date();cutoff.setDate(cutoff.getDate()-56);
  const rides=DATA.activities.filter(a=>a.sport==='Ride'&&isExterior(a)&&a.distance_km>=15&&a.moving_s>0)
    .map(a=>({date:new Date(a.date),speed:a.distance_km*3600/a.moving_s}))
    .filter(x=>x.speed>8&&x.speed<60&&x.date<=new Date());
  const recentBike=rides.filter(x=>x.date>=cutoff);
  const useRecent=recentBike.length>=3;
  const speeds=(useRecent?recentBike:rides).map(x=>x.speed).sort((a,b)=>a-b);
  const mid=Math.floor(speeds.length/2);
  const median=speeds.length?(speeds[mid]+speeds[Math.floor((speeds.length-1)/2)])/2:null;
  const bike=median?72000/median:null;
  const windowData=fitnessWindow(DATA.activities,readActivityNotes(),new Date().toLocaleDateString('sv-SE'));
  const signal=athleteSignals(windowData.rows,windowData.today);
  const calibrated=signal.paired.filter(x=>x.delta!=null).length>=3;
  const firstLeg=m.estimate*Math.pow(.4,1.06);
  const lastLeg=calibrated?firstLeg+4*Math.max(0,Math.min(45,signal.delta)):firstLeg*1.05;
  const legs=[['4 km',firstLeg],['20 km',bike],['4 km',lastLeg]];
  const race=goal()?.date;
  host.innerHTML=`
  <div class="forecast-top">
   <article class="forecast-hero">
    <svg aria-hidden="true" viewBox="0 0 360 360">${Array.from({length:7},(_,i)=>`<rect x="${10+i*12}" y="${10+i*12}" width="${340-24*i}" height="${340-24*i}" rx="${140-i*12}" fill="none" stroke="currentColor" stroke-width="2"/>`).join('')}<path d="M10 183h72" stroke="currentColor" stroke-width="6"/></svg>
    <small>10 KM · ${m.stale?'REFERENCIA HISTÓRICA':'TIEMPO ESTIMADO'}</small>
    ${r?`<div class="forecast-time">${clock(m.estimate)}</div><b>${clock(m.estimate/10)} min/km</b><p>Rango orientativo · ${band(m.estimate,m.uncertainty)}</p>
    <div class="forecast-goal"><span>Objetivo · ${clock(pace10*10)} · ${clock(pace10)}/km</span><strong>${gap>0?clock(gap)+' por recortar':gap===0?'En el límite':clock(-gap)+' de margen'}</strong></div>
    <p>${' '} ${check}</p>`:'<h2>Falta una referencia continua</h2><p>Sincroniza una carrera de al menos 3 km sin pausas largas.</p>'}
   </article>
   <div class="forecast-evidence">
    ${r?evidence(r.source+' · base del cálculo',fmt1(r.km)+' km en '+clock(r.seconds),clock(r.seconds/r.km)+' /km',r):''}
    ${h?evidence('Mejor 10 km equivalente',clock(h.equivalent),Number(h.a.distance_km).toLocaleString('es-ES')+' km · '+clock(h.equivalent/10)+' /km',h):''}
    ${s?evidence('Velocidad reciente',fast.length+' × 3 min · '+clock(mean)+'/km','Tramos rápidos detectados',s):''}
    <div class="forecast-volume"><b>${fmt1(km28)} km</b> · ${m.recentRuns.length} carreras en 28 días · ${m.frequency}/4 semanas</div>
   </div>
  </div>
  ${s?`<details class="forecast-splits"><summary>Ver ritmos de los tramos rápidos · ${date(s)}</summary><div>${fast.map(v=>`<span>Min ${Math.round((v.t-180)/60)}<b>${clock(v.pace)}/km</b></span>`).join('')}</div><p>Ventanas de 3 minutos detectadas en las muestras. Pueden diferir de las vueltas del reloj. El cálculo de 10 km conserva las recuperaciones.</p></details>`:''}
  ${r?`<div class="forecast-distances">${cards.map(([name,km])=>{const v=m.estimate*Math.pow(km/10,1.06),long=km>Math.max(r.km,...m.eligible.map(x=>x.a.distance_km))*1.5;return `<article><small>${name}</small><strong>${clock(v)}</strong><b>${clock(v/km)} /km</b><span>${long?'Extrapolación larga':'Orientativo'} · ${band(v,m.uncertainty+(long?.08:0))}</span></article>`}).join('')}</div>`:''}
  <article class="forecast-race"><div><small>DUATLÓN SPRINT ${/^\d{4}-\d{2}-\d{2}$/.test(race)?' · '+esc(dateLabel(race)):''}</small><strong>${r&&bike?clock(legs.reduce((n,l)=>n+l[1],changes)):'Sin referencia suficiente'}</strong></div>
  ${r&&bike?`<div class="forecast-legs">${legs.map(([label,secs],i)=>`<span>${i===1?'Bici':i===0?'Carrera 1':'Carrera 2'} · ${label}<b>${clock(secs)}</b></span>`).join('')}</div>`:''}
  <p>${bike?'Bici · '+median.toFixed(1)+' km/h · mediana de '+speeds.length+' salidas de al menos 15 km '+(useRecent?'en 56 días':'del histórico')+'. ':''}Supuestos · ${clock(changes)} min en cambios y ${calibrated?'un ajuste de '+Math.round((lastLeg-firstLeg)/4)+' s/km según transiciones comparables (0–45 s/km)':'5 % extra tras la bici hasta reunir tres transiciones comparables'}. Sin corregir por desnivel, viento ni grupo.</p></article>
  <details class="forecast-method"><summary>Cómo se calcula · ${m.runs.length} carreras analizadas</summary>
  <p>${latest?'Última carrera · '+date(latest)+'. ':''}Comparamos carreras continuas de al menos 3 km y tramos de 5 o 10 km de las últimas 12 semanas. Usamos el tiempo transcurrido, incluidas las recuperaciones. Descartamos sesiones con más del 10 % de pausa respecto al tiempo en movimiento.</p>
  <p>Para comparar distancias multiplicamos el tiempo por (distancia objetivo / distancia recorrida) elevado a 1,06. Priorizamos tiempos rápidos y recientes. La distancia, el pulso respecto a tus carreras y la estabilidad de la cadencia ayudan a elegir entre resultados cercanos.</p>
  <p>${m.runs.filter(x=>x.hr).length} con pulso · ${m.runs.filter(x=>x.cadence).length} con cadencia · ${m.runs.filter(x=>x.sampled).length} con ritmo por tramos. El índice de forma incluye otros deportes y no se convierte directamente en segundos. La marca histórica se muestra aparte. El rango refleja dispersión, frecuencia y cobertura de sensores. Es orientativo, sin validación estadística.</p></details>`;
  host.insertAdjacentHTML('afterbegin','<div class="zNav"><button>10 km</button><button>Duatlón</button><button>Distancias</button></div>');
  const raceBox=host.querySelector('.forecast-race'),hero=host.querySelector('.forecast-hero');
  const fold=(node,title)=>{
   if(!node)return;
   const box=document.createElement('details');box.className='fFold';box.innerHTML='<summary>'+title+'</summary>';node.before(box);box.append(node)
  };
  fold(raceBox.querySelector('p'),'Supuestos de carrera');
  if(r){
   fold(hero.querySelector('.forecast-goal + p'),'Cómo afinar tu marca');
   const scale=document.createElement('div');scale.className='fScale';
   const marks=[['Meta',pace10*10],['Estimación',m.estimate]];
   if(h)marks.push(['Histórico',h.equivalent]);
   const values=marks.map(x=>x[1]),lo=Math.min(...values),span=Math.max(...values)-lo||1;
   scale.innerHTML=marks.sort((a,b)=>a[1]-b[1]).map(([label,time])=>'<div>'+label+'<i style="--w:'+(100*lo/time)+'%"></i><b>'+clock(time)+'</b></div>').join('');
   hero.querySelector('.forecast-goal').before(scale);
   hero.querySelector('.forecast-goal span').textContent='Meta · '+clock(pace10)+'/km';
  }
  if(r&&bike){
   const strip=document.createElement('div');strip.className='legStrip';
   legs.forEach(([,secs],i)=>{const el=document.createElement('i');el.style.flex=String(secs);strip.append(el);
    raceBox.querySelectorAll('.forecast-legs span')[i].append(i===1?median.toFixed(1)+' km/h':clock(secs/4)+'/km')});
   raceBox.querySelector('.forecast-legs').before(strip)
  }
  const tabs=host.querySelectorAll('.zNav button');
  tabs.forEach((b,i)=>b.onclick=()=>{host.dataset.view=i;tabs.forEach(x=>x.setAttribute('aria-pressed',x===b))});
  tabs[Number(host.dataset.view)||0].click();
  host.querySelectorAll('[data-run-index]').forEach(btn=>btn.onclick=()=>{const a=DATA.activities[Number(btn.dataset.runIndex)];if(a?.sport==='Run'){navTo('activities');showActivity(Number(btn.dataset.runIndex))}});
 };
 function renderPaceHistory(){
  let host=document.getElementById('pace-history');if(!host){host=document.createElement('article');host.id='pace-history';host.className='card pace-history';document.getElementById('heart').appendChild(host)}
  const m=model(),colors=['#ff5ca8','#ffc45e','#c5fa68','#31c7d4','#6d9bff'],max=Math.max(1,...m.paceMonths.map(([,z])=>z.reduce((a,b)=>a+b,0)));
  host.innerHTML=`<div class="card-head"><div><div class="period-kicker">CARRERA · DISTRIBUCIÓN HISTÓRICA</div><h2>El ritmo de tus kilómetros</h2><p>Tiempo medido por bandas de ritmo. ${m.paceSessions} sesiones con muestras; se excluyen paradas y sesiones sin sensores.</p></div></div><div class="pace-map">${m.paceMonths.length?m.paceMonths.map(([month,z])=>`<div class="pace-month"><div class="pace-stack" aria-label="${month}: ${Math.round(z.reduce((a,b)=>a+b,0)/60)} minutos">${z.map((sec,i)=>`<span style="height:${sec/max*180}px;background:${colors[i]}" title="${month} · ${m.paceLabels[i]} min/km: ${Math.round(sec/60)} min"></span>`).join('')}</div><small>${month.slice(5)}/${month.slice(2,4)}</small></div>`).join(''):'<p>No hay muestras de ritmo. Abre una actividad de carrera para cargar los sensores de Strava.</p>'}</div><div class="pace-legend">${m.paceLabels.map((label,i)=>`<span><i style="background:${colors[i]}"></i>${label} min/km</span>`).join('')}</div><p class="prediction-method">Bandas de velocidad absolutas, no zonas fisiológicas personales. La altura representa tiempo; cada color es un ritmo distinto.</p>`;
 }
})();

/* Calendar-based period highlights: no invented targets or activity estimates. */
(function(){
 const original=window.renderPeriodCards;
 window.renderPeriodCards=function(){
  original();
  const now=new Date(),key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-(start.getDay()+6)%7);
  const today=key(now),monthStart=new Date(now.getFullYear(),now.getMonth()-1,1),monthEnd=new Date(now.getFullYear(),now.getMonth(),1),rows=DATA.activities.filter(a=>a.date&&a.date.slice(0,10)<=today);
  const blocks=[['week',rows.filter(a=>a.date.slice(0,10)>=key(start)),start,7],['month',rows.filter(a=>a.date.slice(0,10)>=key(monthStart)&&a.date.slice(0,10)<key(monthEnd)),monthStart,new Date(now.getFullYear(),now.getMonth(),0).getDate()]];
  for(const [id,activities,begin,days] of blocks){
   const card=document.getElementById(id+'-metrics').closest('article');card.classList.add('period-highlight',id+'-highlight');
   const active=new Set(activities.map(a=>a.date.slice(0,10))),seconds=activities.reduce((n,a)=>n+(Number(a.moving_s)||Number(a.elapsed_s)||0),0),minutes=Math.round(seconds/60);
   document.getElementById(id+'-title').textContent=id==='week'?'Cada día suma':begin.toLocaleDateString('es-ES',{month:'long',year:'numeric'});
   document.getElementById(id+'-caption').textContent=id==='week'?`Desde el ${begin.toLocaleDateString('es-ES',{day:'numeric',month:'short'})} · semana en curso`:'Tu último mes completo';
   const cells=Array.from({length:days},(_,i)=>{const d=new Date(begin);d.setDate(d.getDate()+i);const k=key(d),count=activities.filter(a=>a.date.slice(0,10)===k).length;return `<span class="period-day ${count?'done':''} ${k===today?'today':''}" title="${k}: ${count} sesiones"><small>${id==='week'?['L','M','X','J','V','S','D'][i]:i+1}</small>${id==='week'?`<b>${count?'✓':'·'}</b>`:''}</span>`}).join('');
   const sports=[['Run','🏃','Carrera'],['Ride','🚴','Bici'],['Weight Training','🏋️','Fuerza']].map(([sport,icon,label])=>{const a=activities.filter(x=>x.sport===sport),value=sport==='Weight Training'?`${a.length} sesiones`:`${new Intl.NumberFormat('es-ES',{maximumFractionDigits:1}).format(a.reduce((n,x)=>n+(Number(x.distance_km)||0),0))} km`;return `<div><span>${icon} ${label}</span><strong>${value}</strong></div>`}).join('');
   document.getElementById(id+'-metrics').innerHTML=`<div class="period-hero-number"><strong>${active.size}</strong><span>días en<br>movimiento <small>de ${days}</small></span><i aria-hidden="true">${id==='week'?'↗':'✦'}</i></div><div class="period-calendar ${id==='month'?'month-dots':''}" aria-label="Días con actividad">${cells}</div><div class="period-total"><span><b>${activities.length}</b> sesiones</span><span><b>${Math.floor(minutes/60)} h ${minutes%60} min</b> entrenados</span></div><div class="period-sport-strip">${sports}</div>`;
  }
  const title=document.querySelector('#week .greeting h1');if(title)title.textContent='Tu ritmo de entrenamiento';
  const copy=document.querySelector('#week .greeting p');if(copy)copy.textContent='Constancia, sesiones y evolución. Todo en un vistazo.';
 };
})();

// Athlete-specific comparisons. Missing measurements stay missing.
function athleteSignals(rows,today,profile={}){
 const median=xs=>{const a=xs.filter(Number.isFinite).sort((a,b)=>a-b);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null};
 const recent=rows.filter(x=>today-x.d<84&&today>=x.d).sort((x,y)=>y.d-x.d||Number(y.a.start_epoch||0)-Number(x.a.start_epoch||0));
 const pace=a=>a.moving_s/a.distance_km;
 const runs=recent.filter(({a})=>a.sport==='Run'&&a.distance_km>=2&&pace(a)>=160&&pace(a)<720);
 const intervals=new Set(runs.filter(({a,n})=>{
  const label=[a.name,a.description,n?.description].join(' ');
  if(/serie[s]?\b|interval|fartlek|repetici|\d+\s*[x×]\s*\d/i.test(label))return true;
  return a.samples?.length>=10&&a.samples.every(Array.isArray)&&measuredRunWindows(a).fast.length>=3;
 }).map(x=>x.a));
 const bins=[[],[],[]],paired=[],changes=[];
 for(const {a} of runs){
  const pts=Array.isArray(a.samples)?a.samples:[];
  let j=0;
  for(let i=1;i<pts.length;i++){
   const x=pts[j],y=pts[i];if(!x||!y){j=i;continue}
   const m=y[1]-x[1],t=y[0]-x[0];
   if(m<100&&t<120)continue;
   j=i;
   if(![x[1],y[1],x[2],y[2]].every(Number.isFinite)||m<100||m>300||t<15||t>120||t/m<.16||t/m>.72)continue;
   const grade=(y[2]-x[2])/m;
   if(Math.abs(grade)<=.15)bins[grade<-.02?0:grade>.02?2:1].push(t*1000/m);
  }
  if(intervals.has(a)||a.elapsed_s>a.moving_s*1.1)continue;
  const ride=recent.find(({a:b})=>b.sport==='Ride'&&b.moving_s>=900&&b.start_epoch>0&&a.start_epoch>0&&b.elapsed_s>0&&a.start_epoch-b.start_epoch-b.elapsed_s>=0&&a.start_epoch-b.start_epoch-b.elapsed_s<=900);
  const control=runs.filter(({a:b})=>b!==a&&!intervals.has(b)&&!(b.elapsed_s>b.moving_s*1.1)&&a.avg_hr>0&&b.avg_hr>0&&Math.abs(a.avg_hr-b.avg_hr)<=5&&Math.abs(b.distance_km/a.distance_km-1)<=.35&&a.elevation_m!=null&&b.elevation_m!=null&&Math.abs(a.elevation_m/a.distance_km-b.elevation_m/b.distance_km)<=5&&!!a.summary_polyline===!!b.summary_polyline&&b.start_epoch>0&&!recent.some(({a:c})=>c.sport==='Ride'&&c.start_epoch>0&&c.elapsed_s>0&&Math.abs(b.start_epoch-c.start_epoch-c.elapsed_s)<=900));
  if(ride){
   const ref=median(control.map(x=>pace(x.a)));
   paired.push({pace:pace(a),delta:control.length>=2?pace(a)-ref:null});
  }else if(!changes.length){
   const older=control.filter(x=>x.a.start_epoch<a.start_epoch);
   if(a.start_epoch>0&&older.length>=2)changes.push({hr:a.avg_hr,pace:pace(a),base:median(older.map(x=>pace(x.a))),count:older.length,date:a.date.slice(0,10)});
  }
 }
 const loads=[['Run','Ride'],['Weight Training']].map(sports=>{
  const group=recent.filter(x=>sports.includes(x.a.sport)),week=group.filter(x=>today-x.d<7),base=group.filter(x=>today-x.d>=7&&today-x.d<35);
  const sum=xs=>xs.reduce((v,x)=>v+x.load,0);
  return {points:Math.round(sum(week)),base:base.length?Math.round(sum(base)/4):null,hard:week.filter(x=>x.rpe>=8).length,missing:week.filter(x=>!x.rpe).length};
 });
 const above={};
 for(const sport of ['Run','Ride']){
  const hr=profile[sport];if(!hr)continue;
  let secs=0,all=0;
  for(const x of recent.filter(x=>today-x.d<7&&x.a.sport===sport)){
   const pts=x.a.samples||[];
   for(let i=1;i<pts.length;i++){
    const a=pts[i-1];if(!a||!pts[i])continue;const dt=pts[i][0]-a[0];
    if(dt>0&&dt<=60&&a[3]>=35&&a[3]<=230){all+=dt;if(a[3]>=hr)secs+=dt}
   }
  }
  if(all)above[sport]=Math.round(secs/60);
 }
 return {loads,above,change:changes[0],paired,delta:median(paired.map(x=>x.delta)),terrain:bins.map(b=>b.length>=10?median(b):null),latest:recent[0]};
}
(function(){
 const fields=[
 ['age','Edad · años',18,110],['height','Estatura · cm',100,250],['weight','Peso · kg',30,250],['sleep','Sueño · horas',0,24],
 ['rest','Pulso en reposo ≈',25,150],['max','Máxima observada',90,240],['vo','VO₂ máx. del reloj',10,100],['strength','Días de fuerza / semana',0,7],
 ['Run','Umbral carrera · ppm',80,230],['Ride','Umbral bici · ppm',80,230],['ftp','FTP medido · W',30,700],
 ['first','Primer 4 km · min/km'],['bike','Bici · km/h',10,60],['last','Último 4 km · min/km'],['ten','10 km · min/km'],['trans','Ambos cambios · segundos',0,1200]];
 const goals=()=>{try{return JSON.parse(localStorage.getItem('athleteGoalsV1')||'{}')||{}}catch{return {}}};
 const profile=()=>goals().hybrid?.athlete||{};
 const fmt=s=>{const v=Math.round(s);return (v>=3600?Math.floor(v/3600)+':':'')+String(Math.floor(v/60)%60).padStart(v>=3600?2:1,'0')+':'+String(v%60).padStart(2,'0')};
 const parse=s=>typeof s==='string'&&/^[2-9]:[0-5]\d$/.test(s)?Number(s[0])*60+Number(s.slice(2)):0;
 function edit(){
  const dlg=document.createElement('dialog');dlg.className='hybrid-settings sport-edit';
  dlg.innerHTML='<form><small>ATHLETE OS · MI CUENTA</small><h2>Perfil deportivo</h2><p>Campos opcionales. Deja vacíos los umbrales sin medir. Los objetivos se muestran aparte de las estimaciones.</p><div class="sport-fields">'+fields.map(([id,label,min,max])=>'<label>'+label+'<input name="'+id+'" '+(min==null?'placeholder="m:ss" pattern="[2-9]:[0-5][0-9]"':'type="number" step="'+(['sleep','weight','bike','vo'].includes(id)?'0.1':'1')+'" min="'+min+'" max="'+max+'"')+'></label>').join('')+'</div><p role="status"></p><button>Guardar perfil deportivo</button> <button type="button">Cancelar</button></form>';
  const form=dlg.querySelector('form'),old=profile();
  form.querySelector('p[role]').insertAdjacentHTML('beforebegin','<label style="grid-column:1/-1"><input style="width:auto" type="checkbox" name="keepIntensity"> Mantener intensidad tras fuerza o esfuerzo alto</label>');
  form.elements.keepIntensity.checked=!!old.keepIntensity;
  for(const [id] of fields)form.elements[id].value=old[id]??'';
  dlg.onclose=()=>dlg.remove();form.querySelector('[type=button]').onclick=()=>dlg.close();
  form.onsubmit=async e=>{
   e.preventDefault();const status=form.querySelector('p[role]'),save=form.querySelector('button'),data={};
   for(const [id,,min] of fields){const v=form.elements[id].value;if(v)data[id]=min==null?v:Number(v)}
   if(data.max&&[data.rest,data.Run,data.Ride].some(v=>v>=data.max)){status.textContent='Revisa el pulso máximo y los umbrales.';return}
   save.disabled=true;
   try{const g=goals();g.hybrid={...g.hybrid,athlete:{...data,keepIntensity:form.elements.keepIntensity.checked}};localStorage.setItem('athleteGoalsV1',JSON.stringify(g));await window.flushAthleteStateSync();dlg.close();if(document.querySelector('#predictions.active'))window.renderPredictions();refresh();await loadTrainingServerPlan()}
   catch{if(dlg.open)status.textContent='No se pudo confirmar la sincronización. Vuelve a guardar.';save.disabled=false}
  };
  document.body.append(dlg);dlg.showModal();
 }
 function refresh(){
  if(!document.body.classList.contains('authenticated')||typeof DATA==="undefined"||!DATA?.activities)return;
  const cfg=profile(),now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const w=fitnessWindow(DATA.activities,readActivityNotes(),date),s=athleteSignals(w.rows,w.today,cfg),x=s.latest;
  const signed=v=>(v>0?'+':'')+Math.round(v)+' s/km';
  const tile=(title,v,sub)=>'<div><small>'+title+'</small><strong>'+v+'</strong><span>'+sub+'</span></div>';
  const box=document.createElement('article');box.className='card sport-insight';box.id='sport-insight';
  const leg=Object.entries(w.notes).some(([k,n])=>k.startsWith('strength:')&&n?.state==='done'&&/pierna/i.test(n.muscle)&&w.today-w.day(n.date)>=0&&w.today-w.day(n.date)<=2);
  const feedback=!x?'Sin sesiones recientes':x.n.training_signal==='pain'?'Molestias registradas. Revisa antes de entrenar.':x.n.feeling==='bad'||x.n.training_signal==='fatigue'||x.rpe>=8?'Prioriza recuperación antes de la siguiente sesión intensa.':leg?'Pierna reciente. Comprueba las sensaciones al calentar.':!x.rpe?'Falta tu esfuerzo para afinar la carga.':'Esfuerzo registrado. Revisa el próximo bloque en Entrenamiento.';
  const c=s.change;
  const keys=new Set(w.recentRows.filter(x=>x.a.sport==='Weight Training').map(x=>String(x.a.date).slice(0,10)));
  for(const [k,n] of Object.entries(w.notes))if(k.startsWith('strength:')&&n?.state==='done'&&w.today-w.day(n.date)>=0&&w.today-w.day(n.date)<7)keys.add(n.date);
  const strength=Number(cfg.strength)>0?' · '+keys.size+'/'+Number(cfg.strength)+' días de fuerza':'';
  const review=x&&x.rpe>=8?'Intensidad alta':x&&x.rpe?'Esfuerzo registrado':'Valora el esfuerzo';
  const home=document.getElementById('product-home');
  const log=localStorage.getItem('athleteStravaSyncLogV1');
  let sync;try{sync=JSON.parse(log)}catch{}
  if(home&&sync?.ok&&(sync.added||sync.recovered)&&Date.now()-sync.at<86400000&&x){
   let link=document.getElementById('sport-review-link');
   if(!link){link=document.createElement('button');link.type='button';link.className='sport-profile-link';link.id='sport-review-link';home.prepend(link)}
   link.textContent='Última sesión · '+Math.round(x.minutes)+' min · '+review+' →';
   link.onclick=()=>{navTo('fitness');document.getElementById('sport-insight')?.scrollIntoView({block:'center'})};
  }
  box.innerHTML='<header><h2>Tu respuesta al entrenamiento</h2><button>Perfil deportivo</button></header><p>'+ (x?({Run:'Carrera',Ride:'Bici','Weight Training':'Fuerza'}[x.a.sport]||'Actividad')+' · '+String(x.a.date).slice(0,10).replace(/[^0-9-]/g,'')+' · '+Math.round(x.minutes)+' min · '+(x.rpe?Number(x.rpe)+'/10':'Sin valorar')+' · ':'')+feedback+'</p><section>'+
   s.loads.map((l,i)=>tile(i?'Fuerza · 7 días':'Carrera + bici · 7 días',l.points+' pts',(l.base==null?'Sin base':'Media previa '+l.base)+' · '+l.hard+' intensas · '+l.missing+' sin valorar'+(i?strength:''))).join('')+
   tile('A pulso similar',c?signed(c.pace-c.base):'Sin pareja',c?c.date.replace(/[^0-9-]/g,'')+' · '+fmt(c.pace)+'/km · '+Math.round(c.hr)+' ppm frente a '+c.count+' carreras previas':'Faltan carreras comparables')+
   tile('Carrera tras bici',s.delta==null?'Sin comparar':signed(s.delta),s.paired.length+' posibles transiciones · 84 días')+
   '</section><details><summary>Terreno, umbrales y método</summary><section>'+s.terrain.map((v,i)=>tile(['Bajada','Llano','Subida'][i],v?fmt(v)+'/km':'—','Mediana por tramos')).join('')+'</section><p>'+
   ['Run','Ride'].map((k,i)=>(i?'Bici':'Carrera')+' · '+(cfg[k]?Number(cfg[k])+' ppm · '+(s.above[k]==null?'sin muestras':s.above[k]+' min al umbral o por encima en 7 días'):'umbral pendiente')).join('<br>')+
   '</p><p>Carga por duración y esfuerzo, no fatiga medida. Para comparar ritmos descartamos series detectadas y pausas largas. Comparamos 84 días, ±5 ppm, distancia similar y desnivel por km parecido. Una transición requiere empezar a correr en los 15 min tras pedalear. Los segundos positivos indican más tiempo por km. Terreno por pendiente ±2 %, mínimo 10 tramos con altitud.</p></details>';
  if(goals().hybrid?.valdebebas&&Number(cfg.strength)>=3){
   const guide=document.createElement('details');
   guide.innerHTML='<summary>Fuerza · cómo combinarla con el plan</summary><p>Dos sesiones de torso y una de pierna. Separa la pierna de series y transiciones exigentes. Si persisten las agujetas, registra las sensaciones antes de entrenar.</p><section>'+
    tile('Sentadilla','3 × 6–8','Deja 2–3 repeticiones en reserva')+tile('Prensa','3 × 8–10','Sin llegar al fallo')+tile('Curl + extensión','2 × 10','Por ejercicio')+tile('Peso muerto rumano','2 × 8–10','Controla la bajada')+'</section>';
   box.append(guide);
  }
  box.querySelector('button').onclick=edit;
  if(x){
   const link=document.createElement('button');link.type='button';link.textContent='Revisar última sesión ↗';
   link.onclick=()=>{const index=DATA.activities.indexOf(x.a);if(index>=0){navTo('activities');showActivity(index)}};
   box.querySelector('p').after(link);
  }
  document.getElementById('sport-insight')?.remove();document.getElementById('fitness-load')?.before(box);
  const target=document.querySelector('#predictions .forecast-race');
  if(target){
   document.getElementById('sport-goals')?.remove();
   const a=parse(cfg.first),z=parse(cfg.last),ten=parse(cfg.ten),speed=Number(cfg.bike);
   const demonstrated=w.rows.filter(y=>y.a.sport==='Run'&&y.a.distance_km>=10&&y.a.distance_km<=10.2&&y.a.elapsed_s>0).map(y=>y.a.elapsed_s*10/y.a.distance_km).sort((a,b)=>a-b)[0];
   const potential=ten?ten*10:null;
   const bestRecent=w.rows.filter(y=>w.today-y.d<=84&&y.a.sport==='Run'&&y.a.distance_km>=4.95&&y.a.distance_km<=10.2&&y.a.elapsed_s>0&&y.a.elapsed_s<=y.a.moving_s*1.1).map(y=>y.a.elapsed_s*Math.pow(10/y.a.distance_km,1.06)).filter(n=>n>1500).sort((a,b)=>a-b)[0];
   const v=document.createElement('article');v.id='sport-goals';v.className='card sport-insight';
   v.innerHTML='<header><h2>Objetivos de competición</h2><button>Perfil deportivo</button></header><section>'+
   (demonstrated?tile('10 km · histórico',fmt(demonstrated),'Equivalente por tiempo total'):'')+
   (bestRecent?tile('10 km · referencia reciente',fmt(bestRecent),'Mejor equivalente de 5–10 km · 84 días'):'')+
   (ten?tile('10 km · objetivo',fmt(potential),fmt(ten)+'/km'+(demonstrated?' · Frente al histórico · '+Math.abs(Math.round(demonstrated-potential))+' s '+(demonstrated>potential?'por recortar':'de margen'):'')):'')+
   (a&&z&&speed>0&&Number.isFinite(cfg.trans)?tile('4 · 20 · 4 · objetivo',fmt(4*(a+z)+72000/speed+cfg.trans),fmt(a)+' / '+speed+' km/h / '+fmt(z)+' · '+cfg.trans+' s de cambios'):'')+
   (s.paired.length?tile('Tras la bici',fmt(s.paired[0].pace)+'/km','Última transición posible'):'')+'</section>';
   if(ten&&demonstrated){
    const advice=document.createElement('p');
    const attempts=w.rows.filter(y=>w.today-y.d<=56&&y.a.sport==='Run'&&y.a.distance_km>=10&&y.a.distance_km<=10.2&&y.a.elapsed_s>0&&y.a.elapsed_s/y.a.distance_km<=ten);
    advice.textContent=attempts.length>=2?'Has alcanzado el ritmo objetivo en dos pruebas recientes. Revisa tu meta.':attempts.length?'Ya tienes una referencia reciente a ritmo objetivo. Confírmala en otro 10 km.':'Objetivo por validar. Una carrera continua de 5 o 10 km aportará una referencia más fiable que las series.';
    v.append(advice);
   }
   for(const el of v.querySelectorAll('section>div'))el.className=el.textContent.startsWith('10 km')?'tenGoal':'raceGoal';v.querySelector('button').onclick=edit;
   const more=document.createElement('details');more.innerHTML='<summary>Comparar objetivos</summary>';
   for(const node of v.querySelectorAll('section,p'))more.append(node);
   v.querySelector('h2').replaceWith(more);target.after(v);
  }
 }
 const nav=window.navTo;
 window.navTo=function(page){const result=nav.apply(this,arguments);if(page==='overview'||page==='fitness')refresh();return result};
 const homeRender=window.renderProductHome;
 window.renderProductHome=function(...args){const result=homeRender.apply(this,args);refresh();return result};
 const original=window.renderFitnessLoad;
 window.renderFitnessLoad=function(...a){const result=original.apply(this,a);refresh();return result};
 const predict=window.renderPredictions;
 window.renderPredictions=function(...a){const result=predict.apply(this,a);refresh();return result};
 const button=document.createElement('button');button.className='sport-profile-link';button.type='button';button.textContent='Perfil deportivo';button.onclick=edit;
 document.querySelector('.profile-photo-card')?.after(button);
 window.addEventListener('pageshow',refresh);
})();

function isExterior(a){
 return !a.trainer&&!a.indoor&&!/indoor|cinta|rodillo|virtual|treadmill|spinning|est[aá]tica|zwift/i.test([a.name,a.title,a.strava_sport_type,a.sport_type,a.type].join(' '))&&activityHasGps(a)
}
function zoneReference(rows,sport,cfg,now){
 const run=sport==='Run',pool=[];let gps=0,total=0;
 for(const a of rows){
  const age=(now-Date.parse(String(a.date).slice(0,10)+'T00:00:00'))/86400000;
  if(a.sport!==sport||!(age>=0&&age<365))continue;
  total++;
  if(!isExterior(a))continue;
  gps++;
  const time=run?+a.elapsed_s:+a.moving_s,km=+a.distance_km,v=km*3600/time;
  if(!(time>=(run?1800:1200)&&(!run||time<=5400)&&a.moving_s>=time*.9&&a.moving_s<=time&&v>=(run?6:14)&&v<=(run?24:55)))continue;
  pool.push({date:String(a.date).slice(0,10),km,v,hr:Number(a.avg_hr)})
 }
 const top=list=>list[!run&&list.length>=3?1:0];
 const fast=top(pool.sort((a,b)=>b.v-a.v)),valid=pool.filter(x=>x.hr>=100&&x.hr<=(cfg.max||220)),pulse=top(valid.sort((a,b)=>b.hr-a.hr));
 const fixed=Number(cfg[sport]),manual=fixed>=80&&fixed<=230,rest=+cfg.rest,max=+cfg.max;
 const reserve=run&&!manual&&rest>=25&&max<=240&&max-rest>=60;
 const hr=manual?fixed:reserve?null:pulse?.hr;
 const cuts=reserve?[.6,.7,.8,.9].map(f=>Math.round(rest+(max-rest)*f)):hr?(run?[.85,.9,.95,1]:[.81,.9,.94,1]).map(f=>Math.ceil(f*hr)):null;
 const speed=fast?(run?[1.29,1.14,1.06,1].map(f=>Math.round(3600/fast.v*f)):[.75,.85,.95,1.05].map(f=>Math.round(f*fast.v*10))):null;
 const easy=cuts?valid.filter(x=>x.hr>=cuts[0]&&x.hr<cuts[1]).map(x=>3600/x.v).sort((a,b)=>a-b):[];
 const mid=Math.floor(easy.length/2);
 return {cuts,speed,fast,pulse:manual||reserve?null:pulse,hr,n:pool.length,gps,total,reserve,rest,max,valid:valid.length,easy:easy.length>=3?Math.round((easy[mid]+easy[Math.floor((easy.length-1)/2)])/2):null,count:easy.length}
}
function renderOutdoorZones(){
 const root=document.querySelector('#heart');if(!root)return;
 let card=root.querySelector('#zoneCard');
 if(!card){
  card=document.createElement('article');card.id='zoneCard';card.className='card';root.querySelector('.greeting').after(card);
  const old=document.createElement('details');old.className='card';old.innerHTML='<summary>Histórico general · incluye interior y usa bandas independientes</summary>';
  root.append(old);for(const node of root.querySelectorAll('.hr-history-card,#pace-history'))old.append(node);
  old.ontoggle=()=>{if(old.open)drawHrHistory()};
 }
 const cfg=JSON.parse(localStorage.getItem('athleteGoalsV1')||'{}')?.hybrid||{};
 const run=card.dataset.sport!=='Ride',z=zoneReference(DATA.activities,run?'Run':'Ride',cfg.athlete||{},Date.now());
 const fmt=n=>run?Math.floor(n/60)+':'+String(n%60).padStart(2,'0'):(n/10).toFixed(1).replace('.',',');
 function range(c,i,hr){
  if(!c)return '—';
  const f=hr?String:fmt;
  if(!hr&&run)return i===0?'> '+f(c[0]):i===4?'< '+f(c[3]):f(c[i]+(i===3?0:1))+' – '+f(c[i-1]);
  return i===0?'< '+f(c[0]):i===4?'≥ '+f(c[3]):f(c[i-1])+' – '+f(c[i]-1)
 }
 const ref=x=>x?x.km.toFixed(1)+' km · '+x.date.split('-').reverse().join('/'):'Sin datos';
 card.innerHTML='<div class="zNav"><button aria-pressed="'+run+'">Carrera</button><button aria-pressed="'+!run+'">Bici</button></div><div class="zRow"><small>INTENSIDAD</small><small>PULSO · ppm</small><small>'+(run?'RITMO · min/km':'VELOCIDAD · km/h')+'</small></div>'+
 ['Muy suave','Fácil','Sostenida','Fuerte','Muy fuerte'].map((name,i)=>'<div class="zRow" style="--zc:'+['#78bdff','#51dbc3','#c6f672','#ffc66e','#ff7796'][i]+'"><div><b>Z'+(i+1)+'</b> '+name+'</div><strong>'+range(z.cuts,i,true)+'</strong><strong>'+range(z.speed,i,false)+'</strong></div>').join('')+
 '<div class="zRefs"><div><small>PULSO · '+(z.reserve?'RESERVA':z.pulse?'ESTIMADO':'PERFIL')+'</small><b>'+(z.reserve?z.rest+' → '+z.max+' ppm':z.hr?Math.round(z.hr)+' ppm':'Sin referencia')+'</b>'+(z.reserve?'Reposo aproximado y máximo registrado':z.pulse?ref(z.pulse):z.hr?'Umbral del perfil':'Faltan datos')+'</div>'+
 '<div><small>'+(run?'RODAJE FÁCIL':'VELOCIDAD DE REFERENCIA')+'</small><b>'+(run?(z.easy?fmt(z.easy)+'/km':/^[2-9]:[0-5]\d$/.test(cfg.valdebebas?.easy)?cfg.valdebebas.easy+'/km':'Ritmo de conversación'):z.fast?fmt(Math.round(z.fast.v*10))+' km/h':'Sin referencia')+'</b>'+(run?(z.easy?'Mediana de '+z.count+' carreras con pulso medio en Z2':'Prioriza hablar con comodidad'):ref(z.fast))+'</div></div>'+
 '<details><summary>Cómo se estima · '+z.n+' de '+z.gps+' salidas GPS</summary><p>Últimos 365 días · '+z.total+' registros de este deporte, '+z.gps+' exteriores con GPS, '+z.n+' con duración y velocidad válidas, '+z.valid+' de ellas con pulso válido. '+(run?'De 30 a 90 min, hasta un 10 % de pausa y 6–24 km/h.':'Desde 20 min en movimiento y 14–55 km/h, incluidas rutas largas. Para pulso y velocidad usamos por separado la segunda media más alta si hay al menos tres registros válidos, o la máxima con menos datos.')+'</p><p>'+(z.reserve?'Bandas provisionales al 60, 70, 80 y 90 % de la reserva (máximo menos reposo), sumando el reposo.':('Cortes al '+(run?'85, 90, 95 y 100':'81, 90, 94 y 100')+' % del '+(z.pulse?'pulso medio de referencia.':'umbral del perfil.')))+' '+(run?'Ritmo orientativo al 129, 114, 106 y 100 % del ritmo de la carrera más rápida ('+(z.fast?ref(z.fast):'sin datos')+').':'Velocidad al 75, 85, 95 y 105 % de la referencia. Viento, grupo y terreno influyen.')+' Las columnas son independientes. No son umbrales medidos.</p></details>';
 card.querySelectorAll('.zNav button').forEach((b,i)=>b.onclick=()=>{card.dataset.sport=i?'Ride':'Run';renderOutdoorZones()});
 const refs=card.querySelector('.zRefs'),method=card.querySelector('details');
 method.append(refs);
 const rows=[...card.querySelectorAll('.zRow')].slice(1);
 const visual=document.createElement('div');visual.className='zoneFocus';card.querySelector('.zNav').after(visual);
 const hints=['Recupera sin forzar','Conversación cómoda','Frases cortas','Esfuerzo exigente','Intervalos intensos'];
 function select(i){
  const row=rows[i],c=row.querySelectorAll('strong');
  rows.forEach((item,j)=>item.setAttribute('aria-pressed',i===j));
  visual.style.setProperty('--tone',row.style.getPropertyValue('--zc'));
  visual.innerHTML='<div><small>Z'+(i+1)+' · '+hints[i]+'</small><strong>'+c[0].textContent+' <em>ppm</em></strong><span>'+c[1].textContent+(run?' min/km':' km/h')+'</span></div><div class="zMeter" aria-hidden="true">'+rows.map((r,j)=>'<i style="--level:'+j+';--shade:'+r.style.getPropertyValue('--zc')+';opacity:'+(j===i?1:.24)+'"></i>').join('')+'</div>';
  if(i===1&&run)visual.querySelector('span').textContent=refs.lastElementChild.querySelector('b').textContent+' · guía fácil';
 }
 rows.forEach((row,i)=>{row.tabIndex=0;row.setAttribute('role','button');row.onclick=()=>select(i);row.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();select(i)}}});
 select(1);
 if(!run&&z.gps<z.total){
  method.insertAdjacentHTML('beforeend','<button class="zSave">Revisar GPS con Strava</button><p role="status"></p>');
  const button=card.querySelector('.zSave'),rows=DATA.activities;
  button.onclick=async()=>{
   button.disabled=true;button.textContent='Comprobando rutas…';
   try{
    const res=await fetch('/api/strava/activity-match?review=ride-gps'),data=await res.json();
    if(!res.ok||!Array.isArray(data.rides))throw Error();
    if(DATA.activities!==rows||!card.isConnected)return;
    const saved=readStravaActivitySummaries(),updates={};
    for(const a of rows){
     if(a.sport!=='Ride'||activityHasGps(a))continue;
     const found=data.rides.filter(r=>a.strava_id?String(a.strava_id)===r.strava_id:
       String(a.date).slice(0,10)===r.date.slice(0,10)&&Math.abs(a.moving_s-r.moving_s)<=120&&Math.abs(a.distance_km-r.distance_km)<=Math.max(.25,r.distance_km*.015));
     if(found.length!==1)continue;
     updates[activityNoteKey(a)]={...saved[activityNoteKey(a)],strava_id:found[0].strava_id,has_gps:true,resolved:true,checked_at:Date.now()};
    }
    const merged={...saved,...updates};
    localStorage.setItem('athleteStravaActivitySummariesV1',JSON.stringify(merged));cachedStravaActivitySummaries=merged;
    await window.flushAthleteStateSync();renderOutdoorZones();
    card.querySelector('.zoneFocus').insertAdjacentHTML('afterend','<p>GPS confirmado en '+Object.keys(updates).length+' sesiones adicionales. Sin importar actividades.</p>')
   }catch{button.disabled=false;button.textContent='Revisar GPS con Strava';button.nextElementSibling.textContent='No se pudo completar la revisión. Comprueba tu conexión con Strava.'}
  }
 }
 renderBenchmark(card,cfg)
}
function renderBenchmark(card,cfg){
 const now=new Date(),date=n=>{const d=new Date(now);d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
 const sat=date(6-now.getDay()),sun=date(7-now.getDay());
 if(!cfg.enabled||now.getDay()===0||[sat,sun].some(k=>cfg.unavailable?.includes(k)||DATA.activities.some(a=>String(a.date).startsWith(k)))||sun>=JSON.parse(localStorage.getItem('athleteGoalsV1')||'{}').date)return;
 const key='athleteTrainingOverridesV1',read=k=>JSON.parse(localStorage.getItem(k)||'{}');
 const current=read(key)[sun]?.title;
 if(current==='Umbral · 30 min'){card.insertAdjacentHTML('beforeend','<p>✓ Domingo '+sun.slice(8)+' · Test de umbral programado</p>');return}
 if(current==='Test exterior · 5 km'){
  card.insertAdjacentHTML('beforeend','<details><summary>Test de umbral · 30 min</summary><p>Sustituye el test de 5 km del domingo '+sun.slice(8)+'. Mantiene el sábado intacto.</p><button class="zSave">Cambiar a 30 min</button><p role="status"></p></details>');
 }else
 card.insertAdjacentHTML('beforeend','<details><summary>Preparar test de 5 km</summary><p>Sustituye el sábado '+sat.slice(8)+' por 25 min de bici suave y el domingo '+sun.slice(8)+' por un test exterior. Sirve para contrastar tu 10 km. No mide directamente el umbral.</p><button class="zSave">Programar ambos días</button><p role="status"></p></details>');
 const b=card.querySelector('details:last-child .zSave');
 b.onclick=async()=>{
  b.disabled=true;
  const o=read(key),hist='athleteTrainingChatV1',chat=JSON.parse(localStorage.getItem(hist)||'[]');
  try{
   chat.push({role:'assistant',text:current==='Test exterior · 5 km'?'Test de umbral':'Fin de semana de test de 5 km',beforePlan:JSON.parse(JSON.stringify(o))});
   function set(k,title,sport,purpose,parts){
    const segments=parts.map(([label,minutes,effort])=>({label,minutes,effort})),m=segments.reduce((s,x)=>s+x.minutes,0);
    o[k]={key:k,day:k===sat?'Sábado':'Domingo',title,type:sport.toLowerCase(),sports:[sport],duration:m+' min',planned_minutes:m,purpose,adjusted:true,groups:[{title,items:segments.map(x=>[x.label,x.minutes+' min · esfuerzo '+x.effort+'/10'])}],segments,exercises:[],tags:[]}
   }
   if(current==='Test exterior · 5 km'){
    set(sun,'Umbral · 30 min','Run','Llano, banda de pecho y autolap desactivado. Tras calentar, inicia una actividad independiente de 30 min al máximo esfuerzo uniforme sostenible. Pulsa LAP en el minuto 10. Mantén el esfuerzo al pasar el km 5. Guarda al minuto 30 y trota suave. Usa el pulso medio de la segunda vuelta en Perfil deportivo → Umbral carrera. Aplaza si no estás recuperado.',[['Calentamiento',12,2],...Array.from({length:3},()=>[['Progresivo',.25,6],['Suave',.75,2]]).flat(),['Test · inicio controlado',10,8],['LAP · mantener esfuerzo',20,8],['Vuelta a la calma',8,2]]);
   }else{
   set(sat,'Bici suave · exterior','Ride','Terreno llano y conversación cómoda. Sin cambios fuertes.',[['Calentamiento',5,2],['Pedaleo',15,3],['Vuelta a la calma',5,2]]);
   set(sun,'Test exterior · 5 km','Run','Circuito llano y banda de pecho. Graba los 5 km como actividad aparte. Primer km controlado, tres a esfuerzo firme y último progresivo si vas bien. Manda la distancia, los 24 min son orientativos. Si aparece dolor, para.',[['Calentamiento',12,2],...Array.from({length:3},()=>[['Progresivo',.25,6],['Suave',.75,2]]).flat(),['Primer km',5,7],['Km 2–4',14.5,8],['Último km',4.5,9],['Vuelta a la calma',8,2]]);
   }
   localStorage.setItem(hist,JSON.stringify(chat.slice(-24)));localStorage.setItem(key,JSON.stringify(o));await window.flushAthleteStateSync();await loadTrainingServerPlan();b.textContent='Test programado'
  }catch{b.nextElementSibling.textContent='No se pudo confirmar el guardado. Revisa el plan.'}
 }
}
