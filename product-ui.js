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
    const names={overview:'Inicio',training:'Tu plan',activities:'Actividades',fitness:'Progreso',week:'Tu semana',predictions:'Predicciones',heart:'Pulso',add:'Añadir actividad'};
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
 const oldInit=window.init;window.init=function(){oldInit();extraHome();renderPaceHistory();};
 const oldNav=window.navTo;window.navTo=function(page){oldNav(page);if(page==='overview')extraHome();if(page==='heart')renderPaceHistory();if(page==='predictions')window.renderPredictions();};
 const oldHr=window.drawHrHistory;window.drawHrHistory=function(sport){DATA.heart_rate=model().heart;oldHr(sport);const n=DATA.activities.filter(a=>a.sport===sport&&a.samples?.some(p=>Number(p[3])>0)).length;document.getElementById('hr-zone-note').textContent+=` · ${n} sesiones con muestras. Las sesiones sin sensores no se estiman.`;};
 window.renderPredictions=function(){
  const m=model(),r=m.reference,h=m.historical10k,s=m.speedSession;
  const clock=v=>{const n=Math.round(v);return [Math.floor(n/3600)||null,Math.floor(n/60)%60,n%60].filter(x=>x!==null).map((x,i)=>i?String(x).padStart(2,'0'):x).join(':')};
  const page=document.getElementById('predictions'),host=page.querySelector('.prediction-section');
  page.querySelector('.greeting p').textContent='Tus ritmos de carrera, el objetivo sub-50 y la proyección del duatlón.';
  const date=x=>esc(dateLabel(x.a.date.slice(0,10)));
  const latest=m.runs.slice().sort((x,y)=>x.age-y.age)[0];
  const evidence=(label,value,detail,x)=>`<button type="button" class="forecast-source" data-run-index="${x.a.sourceIndex}"><small>${label} ↗</small><strong>${value}</strong><span>${detail} · ${date(x)}</span></button>`;
  const fast=s?.windows.fast||[],mean=fast.length?fast.reduce((n,x)=>n+x.pace,0)/fast.length:0;
  const gap=Math.round(m.estimate)-3000;
  const band=(seconds,u)=>clock(seconds*(1-u))+' – '+clock(seconds*(1+u));
  const km28=m.recentRuns.reduce((n,x)=>n+Number(x.a.distance_km),0);
  const related=m.eligible.filter(x=>x.a.distance_km>=8&&x.age<=42);
  const check=m.stale?'Falta una carrera reciente para actualizar la estimación.':r?.km>=9.9&&r.km<=10.2?'La referencia cubre prácticamente los 10 km.':!related.length?'Un 5 km continuo a esfuerzo de competición ayudaría a afinar el pronóstico.':'La proyección parte de otra distancia. Un 10 km reciente daría una referencia más directa.';
  const cards=[['5 km',5],['Media maratón',21.0975],['Maratón',42.195]];
  const cutoff=new Date();cutoff.setDate(cutoff.getDate()-56);
  const rides=DATA.activities.filter(a=>a.sport==='Ride'&&a.distance_km>=15&&a.moving_s>0)
    .map(a=>({date:new Date(a.date),speed:a.distance_km*3600/a.moving_s}))
    .filter(x=>x.speed>8&&x.speed<60&&x.date<=new Date());
  const recentBike=rides.filter(x=>x.date>=cutoff);
  const useRecent=recentBike.length>=3;
  const speeds=(useRecent?recentBike:rides).map(x=>x.speed).sort((a,b)=>a-b);
  const mid=Math.floor(speeds.length/2);
  const median=speeds.length?(speeds[mid]+speeds[Math.floor((speeds.length-1)/2)])/2:null;
  const bike=median?72000/median:null;
  const legs=[['4 km',m.estimate*Math.pow(.4,1.06)],['20 km',bike],['4 km',m.estimate*Math.pow(.4,1.06)*1.05]];
  const race=goal()?.date;
  host.innerHTML=`
  <div class="forecast-top">
   <article class="forecast-hero">
    <svg aria-hidden="true" viewBox="0 0 360 360">${Array.from({length:7},(_,i)=>`<rect x="${10+i*12}" y="${10+i*12}" width="${340-24*i}" height="${340-24*i}" rx="${140-i*12}" fill="none" stroke="currentColor" stroke-width="2"/>`).join('')}<path d="M10 183h72" stroke="currentColor" stroke-width="6"/></svg>
    <small>10 KM · ${m.stale?'REFERENCIA HISTÓRICA':'TIEMPO ESTIMADO'}</small>
    ${r?`<div class="forecast-time">${clock(m.estimate)}</div><b>${clock(m.estimate/10)} min/km</b><p>Rango orientativo · ${band(m.estimate,m.uncertainty)}</p>
    <div class="forecast-goal"><span>Objetivo · sub-50</span><strong>${gap>0?clock(gap)+' por recortar':gap===0?'En el límite':clock(-gap)+' de margen'}</strong></div>
    <p>${gap>=0?'Para bajar de 50:00 necesitas promediar menos de 5:00/km.':'Tu proyección está por debajo de 5:00/km.'} ${check}</p>`:'<h2>Falta una referencia continua</h2><p>Sincroniza una carrera de al menos 3 km sin pausas largas.</p>'}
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
  <article class="forecast-race"><div><small>DUATLÓN SPRINT ${/^\d{4}-\d{2}-\d{2}$/.test(race)?' · '+esc(dateLabel(race)):''}</small><strong>${r&&bike?clock(legs.reduce((n,l)=>n+l[1],120)):'Sin referencia suficiente'}</strong></div>
  ${r&&bike?`<div class="forecast-legs">${legs.map(([label,secs],i)=>`<span>${i===1?'Bici':i===0?'Carrera 1':'Carrera 2'} · ${label}<b>${clock(secs)}</b></span>`).join('')}</div>`:''}
  <p>${bike?'Bici · '+median.toFixed(1)+' km/h · mediana de '+speeds.length+' salidas de al menos 15 km '+(useRecent?'en 56 días':'del histórico')+'. ':''}Supuestos · 2 min en cambios y 5 % extra al correr tras la bici. Sin corregir por desnivel, viento ni grupo.</p></article>
  <details class="forecast-method"><summary>Cómo se calcula · ${m.runs.length} carreras analizadas</summary>
  <p>${latest?'Última carrera · '+date(latest)+'. ':''}Comparamos carreras continuas de al menos 3 km y tramos de 5 o 10 km de las últimas 12 semanas. Usamos el tiempo transcurrido, incluidas las recuperaciones. Descartamos sesiones con más del 10 % de pausa respecto al tiempo en movimiento.</p>
  <p>Para comparar distancias multiplicamos el tiempo por (distancia objetivo / distancia recorrida) elevado a 1,06. Priorizamos tiempos rápidos y recientes. La distancia, el pulso respecto a tus carreras y la estabilidad de la cadencia ayudan a elegir entre resultados cercanos.</p>
  <p>${m.runs.filter(x=>x.hr).length} con pulso · ${m.runs.filter(x=>x.cadence).length} con cadencia · ${m.runs.filter(x=>x.sampled).length} con ritmo por tramos. El índice de forma incluye otros deportes y no se convierte directamente en segundos. La marca histórica se muestra aparte. El rango refleja dispersión, frecuencia y cobertura de sensores. Es orientativo, sin validación estadística.</p></details>`;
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
