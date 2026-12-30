/* A focused home screen built only from the signed-in account's real activity data. */
(function () {
  'use strict';
  const el = id => document.getElementById(id);
  const dayKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const number = value => new Intl.NumberFormat('es-ES',{maximumFractionDigits:1}).format(value || 0);
  const dateOf = activity => String(activity.date || '').slice(0,10);
  // Only draw the geometry already present on the device. Do not fetch a stream from Home.
  function todayTrace(points) {
    if(!Array.isArray(points))return '';
    const route=points.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180);
    if(route.length<2)return '';
    const cos=Math.cos(route[0][0]*Math.PI/180);
    let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
    for(const [lat,lon] of route){
      left=Math.min(left,lon*cos);right=Math.max(right,lon*cos);
      bottom=Math.min(bottom,lat);top=Math.max(top,lat);
    }
    const scale=Math.min(212/(right-left),152/(top-bottom));
    if(!Number.isFinite(scale))return '';
    const xy=([lat,lon])=>[120+(lon*cos-(left+right)/2)*scale,90+((top+bottom)/2-lat)*scale].map(n=>n.toFixed(1));
    const stride=Math.ceil(route.length/600);
    const line=route.filter((_,i)=>!(i%stride)||i===route.length-1).map(p=>xy(p).join(',')).join(' ');
    const [x,y]=xy(route[0]),[u,v]=xy(route.at(-1));
    return `<svg viewBox="0 0 240 180" class="today-trace" role="img" aria-label="Trazado GPS de tu actividad">
      <polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#112226" stroke-width="2"/>
      <circle cx="${u}" cy="${v}" r="5" fill="#10232a" stroke="currentColor" stroke-width="3"/></svg>`;
  }
  function todayBlocks(segments){
    const steps=(segments||[]).filter(s=>s.minutes>0&&s.effort>0&&s.effort<=10&&Number.isFinite(Number(s.minutes)));
    if(!steps.length)return '';
    const total=steps.reduce((n,s)=>n+Number(s.minutes),0);
    let x=0;
    return `<svg class="today-blocks" role="img" aria-label="Intensidad prevista por bloques" viewBox="0 0 240 150">
      <path d="M2 32H238M2 70H238M2 108H238" stroke="#ffffff28" stroke-dasharray="3 5"/>
      ${steps.map(s=>{
        const w=236*s.minutes/total,h=12+11*s.effort;
        const rect=`<rect x="${x+2}" y="${134-h}" height="${h}" width="${Math.max(.5,w-Math.min(w*.15,3))}" rx="${Math.min(4,w*.2)}" fill="currentColor" opacity="${.32+s.effort*.067}"/>`;
        x+=w;return rect;
      }).join('')}</svg>`;
  }
  function todaySelection(plans,activities,key){
    const plan=plans.find(p=>p.key===key);
    const rows=activities.filter(a=>dateOf(a)===key).sort((a,b)=>(b.moving_s||0)-(a.moving_s||0));
    return {plan,rows};
  }
  function renderToday(plans,activities,key,notes){
    const card=document.querySelector('#product-home .product-today');
    if(!card)return;
    const {plan,rows}=todaySelection(plans,activities,key);
    const lift=strengthStatus(key,notes,activities);
    const render=index=>{
      const a=rows[index];
      const scheduled=plan&&!plan.unavailable&&(plan.sports.length||plan.segments?.length);
      const lifting=!scheduled&&['done','planned'].includes(lift.state);
      const first=!activities.length&&!lifting&&!scheduled;
      const sport=a?.sport||(lifting?'Weight Training':scheduled?plan.sports[0]:'');
      const mixed=!a&&scheduled&&plan.sports.includes('Ride')&&plan.sports.includes('Run');
      const color=mixed?'#c3a2ff':({Ride:'#ffe96c',Run:'#ff849f','Weight Training':'#79cdff'})[sport]||'#c6fa88';
      const glyph=sportIcons[sport]||(sport?sportIcons.Workout:'<svg viewBox="0 0 24 24"><path d="M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z"/></svg>');
      const status=a?'Registrada':lifting?lift.label:scheduled?'En el plan':first?'Primer paso':plan?'Descanso':'Sin plan';
      const label=mixed?'Bici + carrera':sport?sportName(sport):'Hoy';
      let title='',unit='',art='',metrics=[],hint='';
      if(a){
        const copy={...a};
        restoreCachedStravaSamples(copy);
        art=todayTrace(copy.route?.length?copy.route:decodeActivityPolyline(copy.summary_polyline));
        const duration=sessionDuration(a),pace=sessionPace(a);
        if(Number(a.distance_km)>0){
          title=number(Number(a.distance_km));unit='km';
          if(duration!=='—')metrics.push(['Tiempo',duration]);
        }else title=duration==='—'?label:duration;
        if(pace)metrics.push(['Ritmo',activityClock(pace)+' /km']);
        if(sport==='Ride'&&a.avg_speed_mps>0)metrics.push(['Velocidad',number(a.avg_speed_mps*3.6)+' km/h']);
        if(a.elevation_m>0)metrics.push(['Desnivel','+'+number(a.elevation_m)+' m']);
        if(a.avg_hr>0)metrics.push(['FC media',number(a.avg_hr)+' ppm']);
        if(a.calories>0)metrics.push(['Energía',number(a.calories)+' kcal']);
        if(!metrics.length)hint=a.name||'Actividad de hoy';
      }else if(lifting){
        title=lift.muscle||'Fuerza';hint=lift.state==='done'?'Fuerza registrada hoy':'Sesión de fuerza prevista';
      }else if(scheduled){
        title=plan.title;art=todayBlocks(plan.segments);
        if(plan.duration&&plan.duration!=='Ver bloques')metrics.push(['Duración',plan.duration]);
        if(plan.segments?.length)metrics.push(['Bloques',plan.segments.length]);
        if(!metrics.length)hint='Consulta los bloques de hoy';
      }else{
        title=first?'Tu primera sesión':plan?'Día de descanso':'Plan semanal';
        hint=first?'Conecta Strava o añade una actividad.':plan?'Hoy no tienes cardio programado.':'Consulta tu semana en Entrenamiento.';
      }
      card.style.setProperty('--today-accent',color);
      card.innerHTML=`<div class="today-art ${art?'':'today-symbol'}">${art||glyph}</div>
        <div class="today-head"><span class="today-discipline">${glyph}${label==='Hoy'?'Hoy':'Hoy · '+esc(label)}</span>
        <span class="today-status">${a?'✓ ':''}${esc(status)}</span></div>
        <div class="today-content">
        <h2 class="${a&&unit?'today-distance':''}">${esc(title)}${unit?' <small>'+unit+'</small>':''}</h2>
        ${metrics.length?`<dl>${metrics.slice(0,3).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`:''}
        ${hint?'<p>'+esc(hint)+'</p>':''}</div>
        <div class="today-actions">
        ${a?`<button type="button" class="today-primary" data-product-activity="${activities.indexOf(a)}">Ver actividad ↗</button>`:''}
        <button type="button" class="${a?'today-link':'today-primary'}" data-today-plan data-product-goto="${first?'add':'training'}">${first?'Añadir actividad':a?'Plan de hoy':scheduled?'Ver sesión':'Ver mi plan'} →</button>
        ${rows.length>1?`<button type="button" data-next-today aria-label="Siguiente actividad de hoy, ${index+1} de ${rows.length}">${index+1}/${rows.length} ›</button>`:''}</div>`;
      const next=card.querySelector('[data-next-today]');
      if(next)next.onclick=()=>{render((index+1)%rows.length);card.querySelector('[data-next-today]').focus({preventScroll:true})};
    };
    render(0);
  }
  window.renderProductToday=renderToday;
  function renderProductHome() {
    if (!el('product-home')) return;
    const now = new Date(), today = dayKey(now), monday = new Date(now);
    monday.setDate(now.getDate()-((now.getDay()+6)%7)); monday.setHours(0,0,0,0);
    const weekStart = dayKey(monday);
    const all = (DATA.activities || []).filter(a => a.date && dateOf(a) <= today);
    const week = all.filter(a => dateOf(a) >= weekStart);
    const activeDays = new Set(week.map(dateOf));
    el('product-date').textContent = new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long'}).format(now);
    el('product-week-label').textContent = 'Ver semana →';
    el('product-week-count').textContent = activeDays.size;
    el('product-week-ring').style.setProperty('--week-progress',`${activeDays.size/7*100}%`);
    const minutes=Math.round(week.reduce((n,a)=>n+(Number(a.moving_s)||Number(a.elapsed_s)||0),0)/60);
    el('product-week-copy').textContent = week.length ? `${week.length} ${week.length===1?'sesión':'sesiones'} · ${minutes>=60?Math.floor(minutes/60)+' h ':''}${minutes%60} min` : 'Sin sesiones esta semana';
    el('product-week-days').innerHTML = ['L','M','X','J','V','S','D'].map((label,i)=>{
      const d=new Date(monday);d.setDate(d.getDate()+i);const key=dayKey(d),count=week.filter(a=>dateOf(a)===key).length;
      return `<button type="button" data-open-day="${key}" aria-label="${key} · ${count} ${count===1?"sesión":"sesiones"}" class="product-day ${count?'trained':''} ${key===today?'current':''} ${key>today?'future':''}" title="${esc(d.toLocaleDateString('es-ES',{weekday:'long',day:'numeric'}))}: ${count} sesiones"><span>${label}</span><b>${count?'✓':d.getDate()}</b></button>`;
    }).join('');
    const sports=[['Run','Carrera','km'],['Weight Training','Fuerza','sesiones'],['Ride','Bici','km']];
    el('product-week-sports').innerHTML=sports.map(([sport,label,unit])=>{
      const rows=week.filter(a=>a.sport===sport),value=sport==='Weight Training'?rows.length:rows.reduce((sum,a)=>sum+(Number(a.distance_km)||0),0);
      return `<article class="product-sport-card" style="--sport:${sportColor(sport)}"><div class="product-sport-heading"><span class="product-sport-icon">${sportIcons[sport]||''}</span><span>${label}</span></div><strong>${number(value)}<small>${unit}</small></strong><span class="product-sport-foot">${sport==='Weight Training'?(rows.length?'Fuerza que construyes':'Aún sin sesión registrada'):`${rows.length} ${rows.length===1?'salida registrada':'salidas registradas'}`}</span></article>`;
    }).join('');
    // The training renderer publishes the final plan after adjustments and again on server refresh.
    try { renderTrainingDashboard(); }
    catch { renderToday([],DATA.activities,today,readActivityNotes()); }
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
    const names={overview:'Inicio',training:'Tu plan',activities:'Actividades',fitness:'Estado de forma',week:'Tu semana',predictions:'Predicciones',heart:'Zonas',add:'Añadir actividad'};
    if(names[page])el('crumb').textContent=names[page];
    if(page==='overview')renderProductHome();
    if(page==='week')window.renderPeriodCards();
    if(page==='fitness')document.querySelectorAll('[data-page="fitness"]').forEach(b=>b.classList.add('active'));
  };
  document.addEventListener('click',event=>{
    const route=event.target.closest('[data-product-goto]');
    if(route){
      navTo(route.dataset.productGoto);
      if(route.hasAttribute('data-today-plan')&&route.dataset.productGoto==='training'){
        el('training-view-plan')?.click();
        document.querySelector('.training-jump-today')?.click();
        requestAnimationFrame(()=>document.querySelector('#training .endurance-focus')?.scrollIntoView({block:'start'}));
      }
      return;
    }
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
  host.innerHTML=`<article class="milestone-card streak-spotlight"><div class="streak-top"><small>RACHA SEMANAL</small><span class="streak-flame" aria-hidden="true">🔥</span></div><div class="streak-number">${m.streak}<span>semanas seguidas</span></div><div class="streak-trail" aria-hidden="true">${Array.from({length:12},(_,i)=>`<i class="${i<Math.min(12,m.streak)?'lit':''}"></i>`).join('')}</div><p>${m.activeThisWeek?'✓ Esta semana ya suma':'Tu próxima sesión mantiene la racha'}</p></article>${race&&target?`<article class="milestone-card race-goal"><div class="goal-heading"><small>PRÓXIMA META</small><span>⚑</span></div><h2>${esc(race.name||'Tu próximo objetivo')}</h2><div class="goal-countdown"><strong>${days}</strong><span>${days?'días para competir':'Es el día'}</span></div><div class="goal-footer"><time datetime="${esc(race.date)}">${esc(dateLabel)}</time><button data-product-goto="training">Ver mi plan ↗</button></div></article>`:''}`;
  const globe=document.querySelector('.global-journey-card');
  if(globe){host.after(globe);globe.classList.add('home-globe');globe.querySelector('h2').innerHTML='Tu vuelta al mundo';globe.querySelector('.globe-header h3').textContent='Tu mundo en movimiento';renderGlobalJourney();requestAnimationFrame(()=>{enableWorldGlobe();safelyDrawWorldGlobe()});}
  const intro=root.querySelector('.product-intro h1');if(intro)intro.textContent='Tu día';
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
  page.querySelector('.greeting p').textContent='Tus tiempos estimados a partir de las sesiones registradas.';
  const date=x=>esc(dateLabel(x.a.date.slice(0,10)));
  const cfg10=goal()?.hybrid?.athlete||{},pace10=/^[2-9]:[0-5]\d$/.test(cfg10.ten)?Number(cfg10.ten[0])*60+Number(cfg10.ten.slice(2)):300;
  const gap=Math.round(m.estimate)-pace10*10;
  const changes=Number.isFinite(cfg10.trans)?cfg10.trans:120;
  const band=(seconds,u)=>clock(seconds*(1-u))+' – '+clock(seconds*(1+u));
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
    <div class="timeTrio"></div>`:'<h2>Falta una referencia continua</h2><p>Sincroniza una carrera de al menos 3 km sin pausas largas.</p>'}
   </article>
  </div>
  ${r?`<div class="forecast-distances">${cards.map(([name,km])=>{const v=m.estimate*Math.pow(km/10,1.06),long=km>Math.max(r.km,...m.eligible.map(x=>x.a.distance_km))*1.5;return `<article><div class="routeGlyph" aria-hidden="true"></div><small>${name}</small><strong>${clock(v)}</strong><b>${clock(v/km)} /km</b><span>${long?'Extrapolación larga':'Orientativo'} · ${band(v,m.uncertainty+(long?.08:0))}</span></article>`}).join('')}</div>`:'<article class="forecast-distances">Falta una carrera de referencia.</article>'}
  <article class="forecast-race"><div><small>DUATLÓN SPRINT ${/^\d{4}-\d{2}-\d{2}$/.test(race)?' · '+esc(dateLabel(race)):''}</small><strong>${r&&bike?clock(legs.reduce((n,l)=>n+l[1],changes)):'Sin referencia suficiente'}</strong></div>
  ${r&&bike?`<div class="forecast-legs">${legs.map(([label,secs],i)=>`<span>${i===1?'Bici':i===0?'Carrera 1':'Carrera 2'} · ${label}<b>${clock(secs)}</b></span>`).join('')}</div>`:''}
  <p>${bike?'Bici · '+median.toFixed(1)+' km/h · mediana de '+speeds.length+' salidas de al menos 15 km '+(useRecent?'en 56 días':'del histórico')+'. ':''}Supuestos · ${clock(changes)} min en cambios y ${calibrated?'un ajuste de '+Math.round((lastLeg-firstLeg)/4)+' s/km según transiciones comparables (0–45 s/km)':'5 % extra tras la bici hasta reunir tres transiciones comparables'}. Sin corregir por desnivel, viento ni grupo.</p></article>`;
  host.insertAdjacentHTML('afterbegin','<div class="zNav"><button>10 km</button><button>Duatlón</button><button>Distancias</button></div>');
  const raceBox=host.querySelector('.forecast-race'),hero=host.querySelector('.forecast-hero');
  const fold=(node,title)=>{
   if(!node)return;
   const box=document.createElement('details');box.className='fFold';box.innerHTML='<summary>'+title+'</summary>';node.before(box);box.append(node)
  };
  fold(raceBox.querySelector('p'),'Supuestos de carrera');
  const trio=hero.querySelector('.timeTrio');
  if(trio){
   const times=[['Meta',pace10*10,'Objetivo'],['Histórico',h?.equivalent,h?date(h):'Sin marca'],['Estimación',m.estimate,gap>0?clock(gap)+' por recortar':gap===0?'En meta':clock(-gap)+' de margen']];
   trio.innerHTML=times.map(([label,value,note],i)=>'<'+(i===1&&h?'button type="button"':'div')+'><small>'+label+'</small><strong>'+(value?clock(value):'—')+'</strong><b>'+(value?clock(value/10)+'/km':'')+'</b><span>'+note+(i===1&&h?' ↗':'')+'</span></'+(i===1&&h?'button':'div')+'>').join('');
   if(h)trio.querySelector('button').onclick=()=>{navTo('activities');showActivity(h.a.sourceIndex)};
  }
  if(r&&bike){
   const strip=document.createElement('div');strip.className='legStrip';
   legs.forEach(([,secs],i)=>{const el=document.createElement('i');el.style.flex=String(secs);strip.append(el);
    raceBox.querySelectorAll('.forecast-legs span')[i].append(i===1?median.toFixed(1)+' km/h':clock(secs/4)+'/km')});
   raceBox.querySelector('.forecast-legs').before(strip)
  }
  if(r) installPaceGuide(hero,m.estimate,pace10,clock);
  const tabs=host.querySelectorAll('.zNav button');
  tabs.forEach((b,i)=>b.onclick=()=>{host.dataset.view=i;tabs.forEach(x=>x.setAttribute('aria-pressed',x===b))});
  tabs[Number(host.dataset.view)||0].click();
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
  window.refreshReport?.();
  const now=new Date(),key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-(start.getDay()+6)%7);
  const change=document.getElementById('month-switch'),previous=change.dataset.previous==='1';
  change.textContent=previous?'Mes actual →':'← Mes anterior';
  change.onclick=()=>{change.dataset.previous=previous?'0':'1';window.renderPeriodCards()};
  const today=key(now),monthStart=new Date(now.getFullYear(),now.getMonth()-Number(previous),1),monthEnd=new Date(now.getFullYear(),now.getMonth()+1-Number(previous),1),rows=DATA.activities.filter(a=>a.date&&a.date.slice(0,10)<=today);
  const blocks=[['week',rows.filter(a=>a.date.slice(0,10)>=key(start)),start,7],['month',rows.filter(a=>a.date.slice(0,10)>=key(monthStart)&&a.date.slice(0,10)<key(monthEnd)),monthStart,new Date(monthEnd-1).getDate()]];
  for(const [id,activities,begin,days] of blocks){
   const card=document.getElementById(id+'-metrics').closest('article');card.classList.add('period-highlight',id+'-highlight');
   const active=new Set(activities.map(a=>a.date.slice(0,10))),seconds=activities.reduce((n,a)=>n+(Number(a.moving_s)||Number(a.elapsed_s)||0),0),minutes=Math.round(seconds/60);
   document.getElementById(id+'-title').textContent=id==='week'?'Esta semana':begin.toLocaleDateString('es-ES',{month:'long',year:'numeric'});
   document.getElementById(id+'-caption').textContent=id==='week'?`Desde el ${begin.toLocaleDateString('es-ES',{day:'numeric',month:'short'})} · semana en curso`:previous?'Mes completo':'En curso · hasta el '+now.getDate();
   const prefix=id==='month'?['L','M','X','J','V','S','D'].map(d=>'<small>'+d+'</small>').join('')+'<span></span>'.repeat((begin.getDay()+6)%7):'';
   const cells=prefix+Array.from({length:days},(_,i)=>{const d=new Date(begin);d.setDate(d.getDate()+i);const k=key(d),count=activities.filter(a=>a.date.slice(0,10)===k).length;return `<button type="button" data-open-day="${k}" aria-label="${k} · ${count} ${count===1?"sesión":"sesiones"}" class="period-day ${count?'done':''} ${k===today?'today':''}" title="${k}: ${count} sesiones"><small>${id==='week'?['L','M','X','J','V','S','D'][i]:i+1}</small>${id==='week'?`<b>${count?'✓':'·'}</b>`:''}</button>`}).join('');
   const sports=[['Run','🏃','Carrera'],['Ride','🚴','Bici'],['Weight Training','🏋️','Fuerza']].map(([sport,icon,label])=>{const a=activities.filter(x=>x.sport===sport),value=sport==='Weight Training'?`${a.length} ${a.length===1?'sesión':'sesiones'}`:`${new Intl.NumberFormat('es-ES',{maximumFractionDigits:1}).format(a.reduce((n,x)=>n+(Number(x.distance_km)||0),0))} km`;return `<div><span>${label}</span><strong>${value}</strong></div>`}).join('');
   document.getElementById(id+'-metrics').innerHTML=`<div class="period-hero-number"><strong>${active.size}</strong><span>días en<br>movimiento <small>de ${days}</small></span><i class="active-ring" style="--progress:${active.size/days*100}%" aria-hidden="true"></i></div><div class="period-calendar ${id==='month'?'month-dots':''}" aria-label="Días con actividad">${cells}</div><div class="period-total"><span><b>${activities.length}</b> sesiones</span><span><b>${Math.floor(minutes/60)} h ${minutes%60} min</b> entrenados</span></div><div class="period-sport-strip">${sports}</div>`;
  }
  const title=document.querySelector('#week .greeting h1');if(title)title.textContent='Tu semana';
  const copy=document.querySelector('#week .greeting p');if(copy)copy.hidden=true;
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
 ['test30','Test 30 min · min/km'],['first','Primer 4 km · min/km'],['bike','Bici · km/h',10,60],['last','Último 4 km · min/km'],['ten','10 km · min/km'],['trans','Ambos cambios · segundos',0,1200]];
 const goals=()=>{try{return JSON.parse(localStorage.getItem('athleteGoalsV1')||'{}')||{}}catch{return {}}};
 const profile=()=>goals().hybrid?.athlete||{};
 const fmt=s=>{const v=Math.round(s);return (v>=3600?Math.floor(v/3600)+':':'')+String(Math.floor(v/60)%60).padStart(v>=3600?2:1,'0')+':'+String(v%60).padStart(2,'0')};
 const parse=s=>typeof s==='string'&&/^[2-9]:[0-5]\d$/.test(s)?Number(s[0])*60+Number(s.slice(2)):0;
 function edit(){
  const dlg=document.createElement('dialog');dlg.className='hybrid-settings sport-edit';
  const old=profile();
  const labels=['Edad','Estatura','Peso','Sueño habitual','Pulso en reposo','Pulso máximo','VO₂ máx. del reloj','Fuerza semanal','Umbral de carrera','Umbral de bici','FTP en bici','Test de 30 min','Primeros 4 km','Bici','Últimos 4 km','Carrera de 10 km','Dos transiciones'];
  const units=['años','cm','kg','h','ppm','ppm','ml/kg/min','días','ppm','ppm','W','min/km','min/km','km/h','min/km','min/km','s'];
  const groups=[['Datos personales',0,4,'#cafa88'],['Pulso y rendimiento',4,8,'#ff99b8'],['Pruebas y umbrales',8,12,'#72deec'],['Objetivos',12,17,'#c5b2ff']];
  dlg.innerHTML=`<style>
  dialog.sport-edit{width:min(740px,calc(100vw - 24px));padding:0;background:#0d1b25;border:1px solid #37515c;max-height:90dvh}
  .sport-edit form{padding:clamp(15px,3vw,28px);background:radial-gradient(ellipse at 85% 0,#29453477,transparent 32%)}
  .sport-edit form>small{color:#b7ee85;letter-spacing:.18em}
  .sport-edit form h2{margin:6px 0;font-size:30px}
  .sport-edit fieldset{border:0;min-width:0;margin:20px 0;padding:0}
  .sport-edit legend{padding:0;color:var(--ink);font-weight:680;font-size:16px;margin-bottom:10px}
  .sport-edit .metric-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .sport-edit .metric-grid label{background:#172a36;border:1px solid #314854;border-radius:16px;padding:12px;margin:0;color:#bed0d9;grid-template-rows:1fr auto;min-width:0}
  .sport-edit .metric-grid label:focus-within{border-color:var(--ink)}
  .sport-edit .metric-grid span{display:flex;align-items:baseline;gap:4px;flex-wrap:wrap}
  .sport-edit .metric-grid em{font-size:12px;font-style:normal;color:var(--ink)}
  .sport-edit .metric-grid input{padding:0;min-height:34px;flex:1 1 70px;min-width:0;background:transparent;border:none;font-size:23px;font-weight:700;letter-spacing:-.03em;color:#f5fbff}
  .sport-edit .pref{display:flex;align-items:center;gap:10px}
  .sport-edit .pref input{min-height:20px;width:20px;height:20px;accent-color:#cafa88;flex:none}
  .sport-edit .save-row{display:flex;gap:9px;position:sticky;bottom:0;background:#0d1b25;padding:8px 0}
  .sport-edit .save-row button{width:auto;margin:0}
  .sport-edit .save-row button[type=submit]{flex:1;background:#cafa88;color:#152814}
  .sport-edit .save-row button[type=button]{background:#1b303a;color:#daeaed;border-color:#36515e}
  @media(max-width:480px){.sport-edit .metric-grid label{padding:10px;font-size:12px}.sport-edit .metric-grid span{display:grid;gap:0}.sport-edit .metric-grid input{font-size:21px}}
  </style><form><small>ATHLETE OS</small><h2>Mi perfil deportivo</h2><p>Edita cada valor directamente. Deja en blanco lo que aún no hayas medido.</p>
  ${groups.map(([name,start,end,color])=>`<fieldset style="--ink:${color}"><legend>${name}</legend><div class="metric-grid">${fields.slice(start,end).map(([id,label,min,max],j)=>`<label>${labels[start+j]}<span><input name="${id}" ${min==null?'placeholder="m:ss" pattern="[2-9]:[0-5][0-9]"':'placeholder="—" type="number" step="'+(['sleep','weight','bike','vo'].includes(id)?'0.1':'1')+'" min="'+min+'" max="'+max+'"'}><em>${units[start+j]}</em></span></label>`).join('')}</div></fieldset>`).join('')}
  <fieldset style="--ink:#ffbc95"><legend>Molestias o lesiones</legend>
  <label for="sport-discomfort">Nota personal · opcional</label>
  <textarea id="sport-discomfort" name="discomfort" rows="3" maxlength="1000" placeholder="Zona, desde cuándo y cómo evoluciona…" style="resize:vertical;box-sizing:border-box;width:100%;padding:14px;border:1px solid #405864;border-radius:14px;background:#10212c;color:#eef6fa;font:inherit;font-size:16px"></textarea>
  <p>Se guarda en tu perfil. No modifica el plan ni el porcentaje. Borra el texto y guarda para eliminarla.</p></fieldset>
  <label class="pref"><input type="checkbox" name="keepIntensity">Mantener intensidad tras fuerza o esfuerzo alto</label>
  <label class="pref"><input type="checkbox" name="reserveRun">Calcular zonas de carrera con frecuencia de reserva</label>
  <p role="status"></p><div class="save-row"><button type="submit">Guardar perfil</button><button type="button">Cancelar</button></div></form>`;
  const form=dlg.querySelector('form');
  form.elements.discomfort.value=old.discomfort||"";
  form.elements.reserveRun.checked=!!old.reserveRun;
  form.elements.keepIntensity.checked=!!old.keepIntensity;
  for(const [id] of fields)form.elements[id].value=old[id]??'';
  dlg.onclose=()=>dlg.remove();form.querySelector('[type=button]').onclick=()=>dlg.close();
  form.onsubmit=async e=>{
   e.preventDefault();const status=form.querySelector('p[role]'),save=form.querySelector('button'),data={};
   for(const [id,,min] of fields){const v=form.elements[id].value;if(v)data[id]=min==null?v:Number(v)}
   if(form.elements.discomfort.value.trim())data.discomfort=form.elements.discomfort.value.trim();
   if(data.max&&[data.rest,data.Run,data.Ride].some(v=>v>=data.max)){status.textContent='Revisa el pulso máximo y los umbrales.';return}
   save.disabled=true;
   try{const g=goals();g.hybrid={...g.hybrid,athlete:{...data,reserveRun:form.elements.reserveRun.checked,keepIntensity:form.elements.keepIntensity.checked}};localStorage.setItem('athleteGoalsV1',JSON.stringify(g));await window.flushAthleteStateSync();dlg.close();if(document.querySelector('#predictions.active'))window.renderPredictions();refresh();await loadTrainingServerPlan()}
   catch{if(dlg.open)status.textContent='No se pudo confirmar la sincronización. Vuelve a guardar.';save.disabled=false}
  };
  document.body.append(dlg);dlg.showModal();
 }
 function refresh(){
  if(!document.body.classList.contains('authenticated')||typeof DATA==="undefined"||!DATA?.activities)return;
  const cfg=profile(),now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const w=fitnessWindow(DATA.activities,readActivityNotes(),date);
  formPanel(w,edit,cfg);
  const target=document.querySelector('#predictions .forecast-race');
  if(target){
   const a=parse(cfg.first),z=parse(cfg.last),speed=Number(cfg.bike);
   target.querySelector('.raceTarget')?.remove();
   if(a&&z&&speed>0&&Number.isFinite(cfg.trans)){
    const row=document.createElement('div');row.className='raceTarget';
    row.innerHTML='<small>Objetivo · '+fmt(4*(a+z)+72000/speed+cfg.trans)+'</small><span>Carrera 1<b>'+fmt(a)+'/km</b></span><span>Bici<b>'+speed+' km/h</b></span><span>Carrera 2<b>'+fmt(z)+'/km</b></span>';
    target.querySelector('details').before(row)
   }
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
 const reserve=run&&(!manual||cfg.reserveRun)&&rest>=25&&max<=240&&max-rest>=60;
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


function formReasons(series,key){
 const i=series.findIndex(r=>r.date===key),r=series[i],prev=series[i-1];
 if(!prev)return [];
 const peak=Math.max(.000001,...series.map(v=>v.raw_score));
 return [['acute_load',25,'Trabajo reciente'],['chronic_load',25,'Trabajo sostenido'],['load_28',20,'Volumen en 28 días'],['active_days_28',20,'Días activos en 28 días'],['intensity_28',10,'Intensidad media']].map(([field,weight,label])=>{
  const max=Math.max(...series.map(x=>x[field]))||1;
  return {label,value:weight*(r[field]-prev[field])/max/peak};
 }).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value));
}
function scorePerformance(series,activities,notes,maxHR){
 const byDate=new Map(series.map((r,i)=>[r.date,i]));
 const samples=[],pulse=[];
 for(const a of activities){
  const i=byDate.get(String(a.date).slice(0,10)),km=+a.distance_km,t=+a.elapsed_s||+a.moving_s;
  if(i==null||!['Run','Ride'].includes(a.sport)||!(km>0&&t>0)||!isExterior(a))continue;
  const speed=3600*km/t,hr=Math.round(+a.avg_hr);
  const add=(kind,value,extra={})=>{if(value>0&&Number.isFinite(value))samples.push({kind,i,value,...extra})};
  if(a.sport==='Ride'){
   if(km>=20&&km<=60&&speed>=14&&speed<=55&&a.moving_s>=.92*t)add('ride',speed,{km});
   continue;
  }
  if(speed<5||speed>24)continue;
  const m=Array.isArray(a.samples)&&a.samples.every(Array.isArray)?measuredRunWindows(a):{fast:[]};
  for(const d of [5,10]){
   const split=d===5?m.five:m.ten;
   const seconds=split||(km>=d&&km<=d*1.01?t:0);
   if(seconds>=150*d)add('run'+d,d*3600/seconds,{fullKm:split?0:km});
  }
  if(m.fast.length>=3)add('fast',m.fast.reduce((v,x)=>v+3600/x.pace,0)/m.fast.length,{reps:m.fast.length});
  else if(t>=1200&&hr>=110&&hr<=190&&a.moving_s>=.97*t&&!(a.elevation_m/km>18))
   pulse.push({i,hr,speed});
 }
 // Preserve observations on their actual dates. No imputed efforts on rest days.
 for(const row of series)row.evidence={};
 for(const p of pulse)samples.push({...p,kind:'pulse',value:p.speed});
 for(const s of samples){
  const r=series[s.i];
  if(!r.evidence[s.kind]||r.evidence[s.kind].value<s.value)r.evidence[s.kind]={...s,date:r.date};
 }
 if(notes===undefined&&typeof readActivityNotes==='function')notes=effectiveFitnessNotes(activities,readActivityNotes());
 if(!maxHR&&typeof localStorage!=='undefined'){
  try{maxHR=Number(JSON.parse(localStorage.getItem('athleteGoalsV1')||'{}')?.hybrid?.athlete?.max)||Number(localStorage.getItem('athleteHrMax'))}catch{}
 }
 trainingResponse(series,activities,notes,maxHR);
 dailyForm(series);
}
function trainingResponse(series,activities,notes={},maxHR){
 const days=new Map(series.map(r=>[r.date,r]));
 const seen=new Set();
 for(const r of series)r.work={cardio:0,lifting:0,other:0,strength:false,estimated:0};
 for(const a of activities){
  const r=days.get(String(a.date).slice(0,10));if(!r)continue;
  const key=[a.date,a.sport,a.distance_km||0,a.moving_s||0].join('|');
  const id=String(a.strava_id||a.id||key);if(seen.has(id))continue;seen.add(id);
  const minutes=(+a.moving_s||+a.elapsed_s||0)/60;
  const lift=a.sport==='Weight Training',bike=a.sport==='Ride';
  if(lift)r.work.strength=true;
  if(!(minutes>0&&Number.isFinite(minutes)))continue;
  const rpe=Number(notes[key]?.effort),hr=+a.avg_hr;
  let intensity=1;
  if(rpe>=1&&rpe<=10)intensity=rpe/5;
  else{
   r.work.estimated++;
   if(!lift&&maxHR>=140&&hr>=65&&hr<=maxHR)intensity=Math.max(.4,Math.min(2,(hr/maxHR/.75)**3));
   else if(!lift&&+a.relative_effort>0)intensity=Math.max(.4,Math.min(2,a.relative_effort/minutes));
   else if(r.evidence.fast&&a.sport==='Run')intensity=1.3;
  }
  r.work[lift?'lifting':bike||a.sport==='Run'?'cardio':'other']+=minutes*intensity;
 }
 let slow=0,quick=0;
 const priorGym=[];
 for(const [i,r] of series.entries()){
  const w=r.work,n=notes['strength:'+r.date];
  if(!w.strength&&n?.state==='done'){
   w.strength=true;
   if(+n.minutes>0){w.lifting=+n.minutes;w.estimated++}
  }
  while(priorGym.length&&priorGym[0]<=i-7)priorGym.shift();
  const gym=w.strength?(w.lifting||15):0;
  // A duration-free check-in contributes a small frequency credit, never invented minutes.
  const credit=w.strength?Math.min(50,gym*.35+6)/(1+.25*priorGym.length):0;
  if(w.strength)priorGym.push(i);
  w.gymDays=priorGym.length;
  w.load=w.cardio+w.other+gym;
  const stimulus=w.cardio+.5*w.other+credit;
  // Same sport-adjusted daily dose, two different response times.
  w.dose=stimulus;
  slow+=(stimulus-slow)*(1-Math.exp(-1/42));
  quick+=(stimulus-quick)*(1-Math.exp(-1/7));
  w.adapted=slow;
  w.acute=quick;
  w.balance=slow-quick;
  w.reference=Math.max(30,series[i-1]?.work.reference||0,slow);
  w.base=slow/w.reference;
  w.penalty=Math.min(12,Math.max(0,-w.balance)*.5);
 }
}
function dailyForm(series){
 // Fixed personal benchmarks across the chart. Only past observations enter a day's estimate.
 const weights={run5:15,run10:7,fast:10,pulse:12,ride:11};

 const history=Object.fromEntries(Object.keys(weights).map(k=>[k,[]]));
 const best={};
 const pulses=series.map(r=>r.evidence?.pulse).filter(Boolean);
 for(const k of Object.keys(weights))best[k]=Math.max(0,...series.map(r=>r.evidence?.[k]?.value||0));
 const pulseMax=new Map(pulses.map(p=>[p.hr,Math.max(...pulses.filter(q=>Math.abs(p.hr-q.hr)<=3).map(q=>q.value))]));
 for(const [i,r] of series.entries()){
  let sum=0,mass=0,latest=-Infinity;
  const drivers={};
  for(const [k,weight] of Object.entries(weights)){
   const list=history[k],s=r.evidence?.[k];
   if(s){
    const paired=k!=='pulse'||list.some(p=>Math.abs(p.hr-s.hr)<=3);
    list.push({...s,paired,ratio:s.value/(k==='pulse'?pulseMax.get(s.hr):best[k])});
   }
   const usable=list.filter(p=>p.paired);
   if(!usable.length)continue;
   const age=i-usable.at(-1).i;
   latest=Math.max(latest,i-age);
   const confidence=Math.min(1,usable.length/3)*Math.pow(.5,Math.max(0,age-28)/28);
   // Three strong, recent observations. A single easy session cannot erase them.
   const top=usable.map(p=>({...p,priority:p.ratio*Math.pow(.5,(i-p.i)/90)})).sort((a,b)=>b.priority-a.priority).slice(0,3);
   const denominator=top.reduce((t,p)=>t+p.priority,0);
   const ratio=top.reduce((t,p)=>t+p.priority*p.ratio,0)/denominator;
   drivers[k]={ratio,age,weight:weight*confidence};
   sum+=weight*confidence*ratio;mass+=weight*confidence;
  }
  const base=r.work.base;
  const underlying=100*(165*base+sum)/(165+mass);
  const value=Math.max(0,underlying-r.work.penalty);
  r.form={value:Math.round(value*10)/10,underlying,base,drivers,age:i-latest,coverage:mass/55};
 }
}
function fitnessStat(kind,s){
 if(!s)return '—';
 const seconds=Math.round((kind==='run5'?5:kind==='run10'?10:1)*3600/s.value);
 return kind==='ride'?s.value.toFixed(1).replace('.',',')+' km/h':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+(kind.startsWith('run')?'':' /km');
}
function formComparison(series,kind){
 const end=series.length-1,all=series.map(r=>r.evidence?.[kind]).filter(Boolean);
 const anchor=all.at(-1);
 const comparable=kind==='pulse'?all.filter(s=>Math.abs(s.hr-anchor.hr)<=3):all;
 const best=list=>list.reduce((a,b)=>!a||a.value<=b.value?b:a,null);
 const period=(lo,hi)=>comparable.filter(s=>end-s.i>=lo&&end-s.i<hi);
 const recent=period(0,42),before=period(42,84);
 const pick=rows=>kind==='pulse'?(rows.at(-1)??null):best(rows);
 const current=pick(recent),previous=pick(before);
 return {all:comparable,current,previous,peak:best(comparable),recent,before,
  gain:current&&previous?100*(current.value/previous.value-1):null};
}
function formPanel(w,edit,cfg){
 const root=document.querySelector('#fitness');if(!root?.classList.contains('active'))return;
 const series=DATA.fitness?.daily||[],chart=root.querySelector('.score-history-card'),load=document.querySelector('#fitness-load');
 let board=root.querySelector('#fm-board');
 if(!board){board=document.createElement('div');board.id='fm-board';chart.after(board);board.after(load)}
 let hero=root.querySelector('#fm-top');
 if(!hero){hero=document.createElement('div');hero.id='fm-top';chart.before(hero)}
 root.querySelector('.score-page-head p').textContent='Evolución diaria de tu rendimiento y tu base de entrenamiento.';
 const duration=m=>(m>=60?Math.floor(m/60)+' h ':'')+Math.round(m%60)+' min';
 const weekly=Array.from({length:8},(_,j)=>{
  const rows=w.rows.filter(r=>r.d<=w.today-7*(7-j)&&r.d>w.today-7*(8-j));
  return {mins:Math.round(rows.reduce((n,r)=>n+r.minutes,0)),hard:rows.filter(r=>r.rpe>=8).length,missing:rows.filter(r=>!r.rpe).length,rows};
 });
 const top=Math.max(1,...weekly.map(v=>v.mins));
 hero.innerHTML=`<style>
 #fitness-load,#fitness .score-history-table,#fitness .score-history-card{display:none!important}
 #fm-top{font-variant-numeric:tabular-nums;margin:18px 0;display:grid;grid-template-columns:minmax(0,1.9fr) minmax(270px,1fr);gap:16px}
 #fm-top article{min-width:0;padding:clamp(17px,2vw,30px);border:1px solid #314854;border-radius:26px;background:linear-gradient(130deg,#172b36,#0c1923);overflow:hidden}
 #fm-top article:first-of-type{background:radial-gradient(ellipse at 90% 0,color-mix(in srgb,var(--tone) 12%,transparent),transparent 65%),#0f1d26}
 #fm-top small{font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--tone);text-transform:uppercase}
 #fm-top h2{margin:8px 0;font-size:clamp(25px,2.4vw,36px);line-height:1.15;letter-spacing:-.05em}
 #fm-top p,#fm-top summary,#fm-top .axis{font-size:13px;line-height:1.5;color:#b8cbd3;margin:7px 0}
 #fm-top button{cursor:pointer;color:#d4e5e9;font:inherit;font-weight:600;background:#ffffff06;border:1px solid #ffffff14;border-radius:13px;min-height:44px;padding:8px 13px}
 #fm-top button:hover,#fm-top button:focus-visible{border-color:var(--tone)}
 #fm-top button[aria-pressed=true]{color:#10202a;background:var(--tone)}
 #fm-top nav{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:24px}
 #fm-top .big{font-size:clamp(45px,5vw,76px);font-weight:750;line-height:1.15;letter-spacing:-.06em}
 #fm-top .pair{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px}
 #fm-top aside{border-radius:16px;background:#07121980;padding:13px 17px}
 #fm-top aside b{font-size:22px;display:block;margin:4px 0}
 #fm-top .timeline{position:relative;margin:20px 6px 6px;height:150px;background:repeating-linear-gradient(#abcde51a 0 1px,transparent 1px 37px)}
 #fm-top .timeline>svg{position:absolute;width:100%;height:100%;inset:0;overflow:visible}
 #fm-top input[type=range]{width:100%;accent-color:var(--tone);margin:0;cursor:pointer}
 #fm-top .weeks{height:142px;display:flex;align-items:end;gap:5px;margin:17px 0 4px}
 #fm-top .weeks button{flex:1;padding:0;min-width:0;min-height:44px;height:100%;display:flex;align-items:end;border:0;background:#ffffff05;border-radius:8px}
 #fm-top .weeks i{display:block;width:100%;border-radius:8px;background:#427588}
 #fm-top .weeks [aria-pressed=true] i{background:linear-gradient(#72e2fb,#289bb6)}
 #fm-top footer{padding-top:12px;margin-top:12px;border-top:1px solid #ffffff15}
 #fm-top summary{cursor:pointer;color:var(--tone)}
 #fm-board button[data-profile]{display:flex;align-items:center;gap:16px;width:100%;margin-top:16px;text-align:left;background:linear-gradient(110deg,#203b36,#172936 75%);border:1px solid #426359;color:#eef8fc;border-radius:22px;padding:20px}
 #fm-board button[data-profile]:hover{border-color:#c7fa83}
 #fm-board [data-profile] svg{width:46px;height:46px;flex:none;padding:10px;background:#c7fa83;color:#173729;border-radius:15px}
 #fm-board [data-profile] strong{display:block;font-size:19px;letter-spacing:-.03em}
 #fm-board [data-profile] span span{display:block;margin-top:5px;color:#bed2da;font-weight:450;line-height:1.55}
 #fm-board [data-profile] em{margin-left:auto;color:#c7fa83;font-size:22px;font-style:normal}
 #fm-top .response{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:15px 0}
 #fm-top .response div{color:var(--ink);background:linear-gradient(145deg,color-mix(in srgb,var(--ink) 10%,transparent),#08161d);border-radius:14px;padding:clamp(7px,1vw,15px);font-size:clamp(10px,1vw,13px)}
 #fm-top .response strong{display:block;color:white;font-size:clamp(19px,2vw,30px);margin-top:5px}
 #fm-top .response svg{position:static;overflow:hidden;display:block;width:100%;height:26px;margin:10px 0}
 #fm-top .big{color:#caff90}
 #fm-top [data-load]{background:#07172080;padding:16px;border-radius:18px}
 #fm-top .formula-line{display:grid;grid-template-columns:minmax(0,1fr) 68px 65px;align-items:center;gap:5px;margin:10px 0;font-size:13px;font-variant-numeric:tabular-nums}
 #fm-top .formula-line span:not(:first-child){text-align:right}
 #fm-top .formula-line:first-child{color:#b5c7ce;font-size:12px}
 #fm-top .formula-line span:last-child{color:#c7fa83}
 @media(max-width:980px){#fm-top{grid-template-columns:minmax(0,1fr)}}
 @media(max-width:560px){#fm-top nav button{padding:7px 9px;font-size:13px;flex:auto}#fm-top aside{width:100%}#fm-top .timeline{height:112px}}
 </style><article><nav aria-label="Periodo de forma diaria">${[[30,'30 días'],[90,'90 días'],[180,'6 meses'],[0,'Todo']].map(([n,label])=>`<button data-span="${n}">${label}</button>`).join('')}</nav><div data-chart></div></article>
 <article style="--tone:#78e1f6"><small>Volumen · 8 semanas</small><h2>${duration(weekly[7].mins)}</h2><p>Entrenamiento de los últimos 7 días</p>
 <div class="weeks">${weekly.map((v,i)=>`<button data-week="${i}" aria-label="Hace ${7-i} semanas · ${v.mins} minutos"><i style="height:${100*v.mins/top}%"></i></button>`).join('')}</div>
 <div class="axis pair"><span>Hace 7 semanas</span><span>Hoy</span></div><aside data-volume></aside>
 <footer data-load></footer></article>`;
 const weeklyLoad=rows=>rows.reduce((t,r)=>t+(r.work?.load||0),0);
 const currentLoad=weeklyLoad(series.slice(-7)),baseline=weeklyLoad(series.slice(-35,-7))/4;
 const loadChange=series.length>=35&&baseline>0?Math.round(100*(currentLoad/baseline-1)):null;
 const lastWeek=series.slice(-7),gym=lastWeek.filter(r=>r.work?.strength).length;
 hero.querySelector('[data-load]').innerHTML=`<small>Carga de los últimos 7 días</small><h2>${loadChange==null?'Sin base suficiente':!loadChange?'En tu media':Math.abs(loadChange)+' % '+(loadChange>0?'más':'menos')}</h2><p>${Math.round(currentLoad)} unidades${loadChange==null?'':' · media previa de 4 semanas, '+Math.round(baseline)}</p><p>${gym} ${gym===1?'día':'días'} de fuerza · ${lastWeek.reduce((t,r)=>t+(r.work?.estimated||0),0)} sesiones con esfuerzo estimado</p><details><summary>Cómo contamos el esfuerzo</summary><p>Duración × esfuerzo / 5. Con 30 min a 3/10 sumas 18 unidades y a 8/10 sumas 48. Si falta tu valoración usamos pulso, esfuerzo relativo, tramos rápidos o solo duración. Una fuerza marcada sin duración suma 15 unidades, sin añadir minutos al volumen.</p></details>`;
 const day=d=>new Date(d*86400000).toLocaleDateString('es-ES',{day:'numeric',month:'short',timeZone:'UTC'});
 function volume(i){
  const v=weekly[i],end=w.today-(7-i)*7;
  hero.querySelectorAll('[data-week]').forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
  hero.querySelector('[data-volume]').innerHTML=`<small>${day(end-6)} – ${day(end)}</small><b>${v.rows.length?duration(v.mins):'Sin registros'}</b><p>${v.rows.length} sesiones · ${v.hard} con esfuerzo ≥ 8/10${v.missing?' · '+v.missing+' sin valorar':''}</p>`;
 }
 hero.querySelectorAll('[data-week]').forEach((b,i)=>b.onclick=()=>volume(i));volume(7);
 const names={run5:'carrera de 5 km',run10:'carrera de 10 km',fast:'tramos rápidos',pulse:'ritmo a pulso similar',ride:'bici'};
 const pct=n=>n.toFixed(1).replace('.',',')+' %';
 const change=n=>n===0?'Sin cambio':(n>0?'+':'−')+Math.abs(n).toFixed(1).replace('.',',')+' puntos';
 function show(span){
  hero.dataset.span=span;
  hero.style.setProperty('--tone','#c7fa83');
  hero.querySelectorAll('[data-span]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.span===span));
  const box=hero.querySelector('[data-chart]'),days=span?series.slice(-span):series;
  const now=days.at(-1)?.form,prior=series.at(-29)?.form;
  if(!now){box.textContent='Sin actividades registradas.';return}
  const vals=days.map(r=>r.form.value);
  const ceiling=Math.min(100,Math.ceil((Math.max(...vals)+2)/5)*5);
  const floor=Math.max(0,Math.min(ceiling-15,Math.floor((Math.min(...vals)-2)/5)*5));
  const coords=vals.map((v,i)=>[days.length===1?50:i*100/(days.length-1),100*(ceiling-v)/(ceiling-floor)]);
  const confidence=now.age>56?'Sin referencias recientes':now.coverage<.35?'Pocos datos comparables':now.coverage<.7?'Cobertura parcial':'Buena cobertura';
  box.innerHTML=`<div class="pair"><div><small>Forma estimada · hoy</small><div class="big">${pct(now.value)}</div></div>
  <div><small>Últimos 28 días</small><h2>${prior?change(now.value-prior.value):'—'}</h2><p>${confidence}</p></div></div>
  <div style="margin:30px 9px 0 46px;position:relative">
  <div class="timeline" style="height:196px;background:none;margin:0;touch-action:pan-y;cursor:crosshair">
  ${[0,25,50,75,100].map(y=>`<div style="position:absolute;top:${y}%;width:100%;border-top:1px solid #ffffff17"><span style="position:absolute;right:calc(100% + 9px);transform:translateY(-50%);color:#aac0ca;font-size:11px">${+(ceiling-y*(ceiling-floor)/100).toFixed(1)}%</span></div>`).join('')}
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="dailyShade" x2="0" y2="1"><stop stop-color="#c7fa83" stop-opacity=".32"/><stop offset="100%" stop-color="#c7fa83" stop-opacity="0"/></linearGradient></defs>
  <polygon points="0,100 ${coords.join(' ')} 100,100" fill="url(#dailyShade)"/><polyline points="${coords.join(' ')}" fill="none" stroke="#c7fa83" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>
  <i data-cursor style="position:absolute;inset-block:0;border-left:1px dashed #ffffff80"><i style="position:absolute;width:13px;height:13px;border-radius:50%;background:#c7fa83;box-shadow:0 0 15px #cdff87;border:2px solid #10232b;transform:translate(-55%,-50%)"></i></i></div>
  <div class="pair axis"><span>${dateLabel(days[0].date)}</span><span>${dateLabel(days.at(-1).date)}</span></div></div>
  <input type="range" min="0" max="${days.length-1}" aria-label="Elegir día" ${days.length===1?'disabled':''}>
  <aside aria-live="polite"></aside>
  <details><summary>¿Qué significan los puntos?</summary>
  <p>Son unidades de esfuerzo por día. Por ejemplo, 30 min de carrera a 6/10 suman 36 unidades de carga. El fondo incorpora ese esfuerzo poco a poco y la fatiga reacciona más rápido.</p>
  <p>Un balance positivo indica que últimamente has entrenado por debajo de tu media de fondo. Si es negativo, has acumulado más carga de lo habitual. El balance no mide directamente cómo te sientes.</p></details>
  <details><summary>¿Cómo sale este porcentaje?</summary><div data-formula></div>
  <p>Fondo y fatiga son medias diarias de esfuerzo con más peso para los últimos días. El fondo cambia despacio (42 días) y la fatiga rápido (7 días). El balance es fondo menos fatiga, en unidades de esfuerzo al día.</p>
  <p>El fondo aporta al menos el 75 %. Lo comparamos con tu máximo hasta esa fecha, con un mínimo de referencia de 30 unidades al día. Para este cálculo la fuerza aporta un crédito reducido por día y los otros deportes fuera de carrera y bici cuentan la mitad.</p>
  <p>Hasta un 25 % depende de tus mejores esfuerzos recientes frente a tu histórico. Usamos hasta tres referencias por indicador, con ±3 ppm para ritmos a pulso similar. Con pocos datos o tras 28 días pierden peso.</p>
  <p>Si la fatiga supera al fondo, restamos medio punto por unidad de diferencia, hasta 12. Es un índice personal de ATHLETE OS. El porcentaje no mide tu potencial físico máximo.</p></details>`;
  const slider=box.querySelector('input'),track=box.querySelector('.timeline'),cursor=track.querySelector('[data-cursor]');
  function inspect(i){
   const r=days[i],f=r.form,prev=series[series.length-days.length+i-1]?.form;
   slider.value=i;slider.setAttribute('aria-valuetext',dateLabel(r.date)+' · '+pct(f.value));
   cursor.style.left=coords[i][0]+'%';cursor.firstElementChild.style.top=coords[i][1]+'%';
   const factors=[['Fondo',f.base,165],...Object.entries(f.drivers).map(([k,v])=>[({run5:'Carrera 5 km',run10:'Carrera 10 km',fast:'Series',pulse:'Pulso similar',ride:'Bici'})[k],v.ratio,v.weight])];
   const total=factors.reduce((sum,row)=>sum+row[2],0);
   box.querySelector('[data-formula]').innerHTML=`<div class="formula-line"><span>${dateLabel(r.date)}</span><span>Nivel</span><span>Peso</span></div>${factors.map(([label,level,weight])=>`<div class="formula-line"><span>${label}</span><span>${pct(100*level)}</span><span>${pct(100*weight/total)}</span></div>`).join('')}`;
   const signals=Object.keys(f.drivers).filter(k=>f.drivers[k].age===0).map(k=>names[k]);
   const summary=signals.length?'Nueva referencia de '+signals.join(' y ')+'.':!Object.keys(f.drivers).length?'Estimación basada solo en la carga.':r.work.strength?'La fuerza cuenta en tu carga.':r.sessions?'Sesión incluida en ambas medias.':'Sin sesión registrada.';
   const penalty=Math.max(0,Math.round(f.underlying*10)/10-f.value);
   box.querySelector('aside').innerHTML=`<div class="pair"><small>${dateLabel(r.date)}</small><b>${pct(f.value)}</b></div><p>${prev?change(Math.round((f.value-prev.value)*10)/10)+' desde ayer · ':''}${Math.round(r.hours*60)} min</p><div class="response">${[['Fondo',42,'adapted','#baf978'],['Fatiga',7,'acute','#ffac87'],['Balance',0,'balance','#7be3ed']].map(([label,n,key,color])=>{
 const v=r.work[key],values=series.slice(Math.max(0,series.length-days.length+i-27),series.length-days.length+i+1).map(d=>d.work[key]),lo=Math.min(...values),range=Math.max(.01,Math.max(...values)-lo);
 return `<div style="--ink:${color}">${label}<strong>${v>0&&!n?'+':''}${v.toFixed(1).replace('.',',')}</strong><svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points="${values.map((y,j)=>[j*100/Math.max(1,values.length-1),22-20*(y-lo)/range]).join(' ')}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>${n?n+' días':'Fondo − fatiga'}</div>`
 }).join('')}</div><p>Base y rendimiento <b>${pct(f.underlying)}</b> · Fatiga <b>${penalty>.04?'−'+penalty.toFixed(1).replace('.',','):'0'} pts</b></p><p>${summary}</p>`;

  }
  slider.oninput=()=>inspect(+slider.value);
  const pick=e=>{const b=track.getBoundingClientRect();inspect(Math.round(Math.min(1,Math.max(0,(e.clientX-b.left)/b.width))*(days.length-1)))};
  track.onpointerdown=pick;track.onpointermove=e=>{if(e.buttons||e.pointerType==='mouse')pick(e)};
  inspect(days.length-1);
 }
 hero.querySelectorAll('[data-span]').forEach(b=>b.onclick=()=>show(+b.dataset.span));
 show(+(hero.dataset.span||90));
 const display=m=>Math.floor(m/60)?Math.floor(m/60)+' h '+Math.round(m%60)+' min':m+' min';
 const groups=[['Run','Carrera','#ff86ab'],['Ride','Bici','#ffda67'],['Weight Training','Fuerza','#80c8ff'],['other','Otros','#b4a1ff']];
 function draw(offset){
  const end=w.today-offset,week=w.rows.filter(r=>r.d<=end&&r.d>end-7),prior=w.rows.filter(r=>r.d<=end-7&&r.d>end-14);
  const sum=rows=>Math.round(rows.reduce((t,r)=>t+r.minutes,0)),total=sum(week);
  const date=d=>new Date(d*86400000).toLocaleDateString('es-ES',{day:'numeric',month:'short',timeZone:'UTC'});
  const blocks=groups.map(([id,label,color])=>{
   const match=r=>id==='other'?!groups.some(g=>g[0]===r.a.sport):r.a.sport===id;
   const rows=week.filter(match),min=sum(rows),before=sum(prior.filter(match));
   return {label,color,rows,min,before};
  }).filter(b=>b.min||b.before);
  const hard=week.filter(r=>r.rpe>=8).length,unrated=week.filter(r=>!r.rpe).length;
  const bands=[['Suave · 1–3','#68d9c6',1,3],['Medio · 4–7','#ffcf69',4,7],['Alto · 8–10','#ff879e',8,10],['Sin valorar','#91a3b4',0,0]].map(([label,color,lo,hi])=>({label,color,min:sum(week.filter(r=>r.rpe>=lo&&r.rpe<=hi))})).filter(b=>b.min);
  board.innerHTML=`<section class="fm-week"><div class="fm-head"><div><small>TRABAJO REAL · ${date(end-6)} – ${date(end)}</small><h2>${display(total)} · ${week.length} sesiones</h2></div>
  <div class="fm-pick"><button data-prev aria-label="Siete días antes">←</button><button data-now>Hoy</button><button data-next aria-label="Siete días después" ${offset?'':'disabled'}>→</button></div></div>
  <p>${total===sum(prior)?'Mismo tiempo':Math.abs(total-sum(prior))+' min '+(total>sum(prior)?'más':'menos')} que los 7 días previos · ${hard} ${hard===1?"sesión":"sesiones"} con esfuerzo 8–10/10${unrated?' · '+unrated+' sin valorar':''}</p>
  <div class="fm-sports">${blocks.map(b=>`<div style="--sport:${b.color}"><small>${b.label} · ${b.rows.length}</small><strong>${display(b.min)}</strong><i style="width:${100*b.min/Math.max(1,b.min,b.before)}%"></i><i style="width:${100*b.before/Math.max(1,b.min,b.before)}%"></i><span>Antes · ${display(b.before)}</span></div>`).join('')}</div>
  ${bands.length?`<div style="margin:22px 0"><small>Tiempo por esfuerzo percibido</small><div style="display:flex;gap:3px;border-radius:10px;overflow:hidden;height:10px;margin:12px 0">${bands.map(b=>`<i style="flex:${b.min};background:${b.color}"></i>`).join('')}</div><div class="fm-factors">${bands.map(b=>`<span><b style="color:${b.color}">●</b> ${b.label} · ${display(b.min)}</span>`).join('')}</div></div>`:''}
  <details><summary>Ver sesiones y esfuerzo</summary>${week.sort((a,b)=>b.d-a.d).map((r,i)=>`<button data-session="${i}">${date(r.d)} · ${esc(sportName(r.a.sport))} · ${Math.round(r.minutes)} min · ${r.rpe?r.rpe+'/10':'Valorar'} ↗</button>`).join('')}</details></section>
  <div class="fm-settings"><button data-profile><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/></svg><span><strong>Mi perfil deportivo</strong><span>${[['weight','kg'],['rest','ppm en reposo'],['vo','VO₂ máx.']].filter(([id])=>Number(cfg[id])>0).map(([id,label])=>Number(cfg[id]).toLocaleString('es-ES')+' '+label).join(' · ')||'Datos personales y umbrales'}</span></span><em aria-hidden="true">↗</em></button><button data-objectives><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 22V3q4-3 8 0t8 0v11q-4 3-8 0t-8 0"/></svg><span><strong>Ajustar objetivos</strong><span>Competición, fechas y disponibilidad</span></span><em aria-hidden="true">↗</em></button></div>`;
  board.querySelector('[data-prev]').onclick=()=>draw(offset+7);board.querySelector('[data-next]').onclick=()=>draw(Math.max(0,offset-7));board.querySelector('[data-now]').onclick=()=>draw(0);
  board.querySelector('[data-profile]').onclick=edit;
  board.querySelector('[data-objectives]').onclick=()=>openProjectSettings(JSON.parse(localStorage.getItem('athleteGoalsV1')||'{}')||{});
  board.querySelectorAll('[data-session]').forEach((b,i)=>b.onclick=()=>openEffortReview(week[i].a));
 }
 draw(0);
}
function effortRanks(activities,sport,distances,saved=null){
 const lists=Object.fromEntries([...distances,'distance','duration','climb','speed'].map(d=>[d,[]])),seen=new Set();
 const bike=sport==='Ride';
 for(const a of activities){
  if(a.sport!==sport||!(a.distance_km>0))continue;
  const id=a.strava_id||a.id||activityNoteKey(a);if(seen.has(id))continue;seen.add(id);
  const km=Number(a.distance_km),secs=Number(a.moving_s),elapsed=Number(a.elapsed_s)||secs;
  for(const [key,value] of [['distance',km],['duration',secs],['climb',Number(a.elevation_m)],['speed',km>=(bike?10:1)&&secs>0?km*3600/secs:0]]){
   if(value>0&&Number.isFinite(value))lists[key].push({value,a});
  }
  const pts=Array.isArray(a.samples)?a.samples:[];
  const valid=pts.length>=10&&pts.every(Array.isArray)&&Math.abs(pts.at(-1)[1]-km*1000)<=km*60;
  for(const distance of distances){
   if(km<distance*.94)continue;
   const recorded=bike&&saved&&storedRideMarks(a,saved)?.[distance];
   if(Number.isFinite(recorded)&&recorded>0){lists[distance].push({a,value:recorded});continue}
   let best=Infinity,j=0;
   if(valid)for(let i=1;i<pts.length;i++){
    const [t,d]=pts[i],[u,s]=pts[i-1],dt=t-u;
    if(![t,d,u,s].every(Number.isFinite)||dt<=0||(dt>30&&(!bike||d-s>100))||d<s||d-s>(bike?32:8)*dt){j=i;continue}
    const start=d-distance*1000;if(pts[j][1]>start)continue;
    while(j+1<i&&pts[j+1][1]<=start)j++;
    const [l,x]=pts[j],[r,y]=pts[j+1];
    if(r-l>30&&start!==x)continue;
    const sec=t-l-(start-x)*(r-l)/(y-x);
    if(sec>=distance*(bike?36:120))best=Math.min(best,sec);
   }
   if(Number.isFinite(best))lists[distance].push({a,value:best});
   else if(Math.abs(km/distance-1)<=.005&&elapsed>distance*(bike?36:120))lists[distance].push({a,value:elapsed,full:true});
  }
 }
 for(const [key,items] of Object.entries(lists)){
  items.sort((a,b)=>Number(key)?a.value-b.value:b.value-a.value);
  if(bike)lists[key]=items.filter((r,i)=>!items.slice(0,i).some(q=>overlappingRide(r.a,q.a)));
 }
 return lists;
}
function renderRecords(){
 const root=document.getElementById('records');if(!root)return;
 const time=n=>{const t=Math.round(n);return [Math.floor(t/3600)||null,Math.floor(t/60)%60,t%60].filter(v=>v!=null).map((v,i)=>i?String(v).padStart(2,'0'):v).join(':')};
 const number=n=>Number(n).toLocaleString('es-ES',{maximumFractionDigits:2});
 let sport='Run',selected=5,exact=false,lists;
 const distances={Run:[.4,.8,1,1.609,3,5,10,15,20,21.0975,30,42.195],Ride:[1,5,10,20,30,40,50,80,90,100,160,180,200]};
 const labels={distance:'Distancia',duration:'Duración',climb:'Desnivel',speed:'Media',0.4:'400 m',0.8:'800 m',1.609:'Milla',21.0975:'Media maratón',42.195:'Maratón'};
 const title=k=>labels[k]||number(k)+' km';
 function draw(rebuild){
  const bike=sport==='Ride';
  if(rebuild)lists=effortRanks(DATA.activities,sport,distances[sport],readStravaActivitySummaries());
  const keys=[...distances[sport],'distance','duration','climb','speed'].filter(k=>lists[k].length);
  if(!keys.includes(selected))selected=keys[0];
  const timed=typeof selected==='number',rows=(lists[selected]||[]).filter(r=>!exact||!r.full).slice(0,10);
  const result=r=>timed?(r.full?'≈ ':'')+time(r.value):selected==='duration'?time(r.value):number(r.value)+({distance:' km',climb:' m',speed:' km/h'}[selected]);
  const speed=r=>{const k=timed&&!r.full?selected:r.a.distance_km,t=timed?r.value:r.a.moving_s;return t>0?bike?(k*3600/t).toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+' km/h':time(t/k)+'/km':''};
  const extra=r=>selected==='speed'?time(r.a.moving_s)+' en movimiento':speed(r);
  const gap=r=>timed&&Math.round(r.value)>Math.round(rows[0].value)?'+'+time(Math.round(r.value)-Math.round(rows[0].value)):'';
  const date=r=>esc(dateLabel(r.a.date.slice(0,10)));
  const podium=(r,i)=>`<button data-result="${i}" class="pr-medal" style="--metal:${['#ffda60','#d9e6f4','#ff9c62'][i]}">
    <span class="pr-cap"><b>${i+1}</b>${['Oro · Récord','Plata','Bronce'][i]}<i>↗</i></span>
    <strong>${result(r)}</strong><span class="pr-speed">${extra(r)}</span>
    <span class="pr-foot">${date(r)}<em>${gap(r)}</em></span></button>`;
  const line=(r,i)=>`<button class="pr-row" data-result="${i}"><b>${i+1}</b>
    <span>${date(r)}<small>${number(r.a.distance_km)} km · ${timed&&!r.full?'Tramo':'Sesión'}</small></span>
    <span class="pr-speed">${extra(r)}</span><strong>${result(r)}<em>${gap(r)}</em></strong><i>↗</i></button>`;
  root.style.setProperty('--race-accent',bike?'#5adff6':'#ff799f');
  root.innerHTML=`<style>
  #records .pr-cap,#records .pr-foot{display:flex;align-items:center;gap:10px}
  #records .fm-pick{background:#09151c;border:1px solid #2a414b;padding:5px;border-radius:18px}
  #records .fm-pick button{min-width:102px;border:0;background:transparent}
  #records button[aria-pressed=true]{background:var(--race-accent);color:#152129}
  #records .fm-keys{gap:6px;margin:9px 0}
  #records .fm-keys button{padding:9px 13px;border-radius:22px}
  #records .pr-types button{font-size:13px;min-height:40px}
  #records .pr-types button:not([aria-pressed=true]){background:transparent}
  #records .pr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px;margin:16px 0}
  #records .pr-medal{box-shadow:inset 0 4px var(--metal);display:grid;gap:10px;text-align:left;overflow:hidden;padding:clamp(16px,1.7vw,25px);border-radius:23px;border:1px solid color-mix(in srgb,var(--metal) 34%,#132332);background:repeating-radial-gradient(circle at 112% 104%,transparent 0 11px,#ffffff08 12px 13px,transparent 14px 21px),radial-gradient(ellipse at right top,color-mix(in srgb,var(--metal) 17%,transparent),transparent 80%),#13202d}
  #records .pr-medal:first-child{background:repeating-radial-gradient(circle at 112% 100%,transparent 0 12px,#ffffff0e 13px 15px,transparent 16px 24px),linear-gradient(115deg,#182729,#3f3925);border-color:#cfad5b}
  #records .pr-cap{font-size:11px;text-transform:uppercase;letter-spacing:.11em;color:var(--metal)}
  #records .pr-cap b,#records .pr-row b{background:var(--metal,#223440);color:#13202c;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;font-size:15px;letter-spacing:0}
  #records i{font-style:normal;margin-left:auto}
  #records .pr-medal strong{font-size:clamp(26px,3vw,46px);letter-spacing:-.05em;line-height:1.1;margin-top:8px;color:#fff}
  #records .pr-speed{color:var(--race-accent);font-size:clamp(16px,1.45vw,22px);font-weight:700;letter-spacing:-.025em}
  #records .pr-foot{margin-top:8px;padding-top:14px;border-top:1px solid #ffffff20;justify-content:space-between;font-size:13px;color:#bfd0d7}
  #records em{font-size:12px;font-style:normal;color:#bfd0d7;font-weight:500;letter-spacing:0}
  #records .pr-row{display:grid;grid-template-columns:34px minmax(0,1fr) 24% 24% 18px;gap:14px;width:100%;margin-bottom:7px;align-items:center;text-align:left;padding:13px 18px;background:linear-gradient(100deg,#152532,#101c26);border-color:#273d48}
  #records .pr-row b{color:#ccdbe5}
  #records .pr-row small,#records .pr-row em{display:block;color:#a6bbc9;font-size:12px;font-weight:450;letter-spacing:0;text-transform:none;margin-top:4px}
  #records .pr-row strong,#records .pr-row .pr-speed{text-align:right;font-size:18px}
  #records .pr-row:hover,#records .pr-medal:hover{border-color:var(--race-accent)}
  #records details{padding:14px 0;color:#b9d1da;font-size:14px}
  #records summary{cursor:pointer}
  #records [data-progress]{font-size:13px;color:#aec4ce}
  @media(max-width:850px){
   #records .pr-grid{grid-template-columns:1fr;gap:8px}
   #records .pr-medal{grid-template-columns:1fr auto;align-items:center;gap:5px;padding:14px 16px;border-radius:17px}
   #records .pr-cap,#records .pr-foot{grid-column:1/-1}
   #records .pr-foot{margin-top:4px;padding-top:9px}
   #records .pr-medal strong{margin:4px 0;font-size:25px}
   #records .pr-medal:first-child strong{font-size:30px}
   #records .pr-row{grid-template-columns:28px 1fr auto;gap:4px 10px;padding:12px}
   #records .pr-row b{grid-row:1/3;width:28px;height:28px}
   #records .pr-row span:nth-child(2){grid-row:1/3;font-size:12px}
   #records .pr-row strong{grid-area:1/3;font-size:16px}
   #records .pr-row .pr-speed{grid-area:2/3;font-size:14px}
   #records .pr-row i,#records .pr-row em{display:none}
   #records .fm-keys button{font-size:12px;padding:8px 11px}
  }
  </style><div class="fm-head"><div><small>TU HISTORIAL · TOP 10</small><h1>Récords</h1></div><div class="fm-pick"><button data-run aria-pressed="${!bike}">Carrera</button><button data-bike aria-pressed="${bike}">Bici</button></div></div>
  ${[true,false].map(group=>`<div class="fm-keys ${group?'':'pr-types'}">${keys.map((k,i)=>(typeof k==='number')===group?`<button data-rank="${i}" aria-pressed="${selected===k}">${title(k)}</button>`:'').join('')}</div>`).join('')}
  <div class="fm-head"><h2>${rows.length?title(selected)+' · Top '+rows.length:'Sin registros comparables'}</h2>${timed?'<button data-exact aria-pressed="'+exact+'">Solo tramos medidos</button>':''}</div>
  <div class="pr-grid">${rows.slice(0,3).map(podium).join('')}</div>
  ${rows.slice(3).map((r,i)=>line(r,i+3)).join('')}
  <details><summary>Cómo se calculan las marcas</summary><p>${timed?'Una marca por actividad. ≈ indica el tiempo de la sesión completa a ±0,5 % de la distancia, sin parcial exacto. Los tiempos con + indican la diferencia con el primer puesto.':selected==='speed'?'Media en movimiento desde '+(bike?'10 km':'1 km')+'.':'Datos de la actividad completa.'} Incluye interior y exterior. ${bike?'La velocidad del tramo incluye las paradas. Para las sesiones completas usamos la distancia real y el tiempo indicado. Las grabaciones simultáneas de distancia y duración casi idénticas cuentan una vez.':''}</p></details>
  ${bike?'<div class="fm-head"><button data-repair>Recuperar parciales de Strava</button><span role="status" data-progress></span></div>':''}`;
  const repair=root.querySelector('[data-repair]');
  if(repair){
   const report=text=>{const el=root.querySelector('[data-progress]');if(el)el.textContent=text};
   repair.disabled=rideReviewRunning;
   report(DATA.activities.filter(a=>a.sport==='Ride').length+' de bici · '+DATA.activities.length+' actividades');
   repair.onclick=async()=>{
    repair.disabled=true;
    try{const msg=await reviewRideMarks(distances.Ride,report);draw(true);report(msg)}
    catch(e){draw(true);report(e.message||'Revisión interrumpida. Puedes reanudarla.')}
   };
  }
  root.querySelector('[data-run]').onclick=()=>{sport='Run';selected=5;draw(true)};
  root.querySelector('[data-bike]').onclick=()=>{sport='Ride';selected=20;draw(true)};
  root.querySelectorAll('[data-rank]').forEach((b,i)=>b.onclick=()=>{selected=keys[i];draw(false)});
  root.querySelector('[data-exact]')?.addEventListener('click',()=>{exact=!exact;draw(false)});
  root.querySelectorAll('[data-result]').forEach((b,i)=>b.onclick=()=>{navTo('activities');showActivity(DATA.activities.indexOf(rows[i].a))});
 }
 draw(true);
}
function matchRecordRides(local,remote,saved,matches){
 const pairs=[],used=new Map(),keys=new Map();
 for(const a of local){
  const key=activityNoteKey(a);
  keys.set(key,(keys.get(key)||0)+1);
  const known=String(a.strava_id||saved[key]?.strava_id||matches[key]||'');
  const choices=remote.filter(r=>{
   if(known&&known!==String(r.strava_id))return false;
   if(!/^\d+$/.test(r.strava_id)||!a.date||!r.date)return false;
   const same=a.date.slice(0,10)===r.date.slice(0,10);
   return (same||known&&Math.abs(Date.parse(a.date)-Date.parse(r.date))<86400000)&&
     Math.abs(a.moving_s-r.moving_s)<=Math.max(90,a.moving_s*.025)&&
     Math.abs(a.distance_km-r.distance_km)<=Math.max(.15,a.distance_km*.015);
  });
  const precise=choices.filter(r=>{
   const dt=Math.abs(Date.parse(a.date)-Date.parse(r.date));
   return dt%3600000<=2000&&dt<=7202000&&Math.abs(a.distance_km-r.distance_km)<.15;
  });
  const selected=precise.length===1?precise:choices;
  if(selected.length!==1)continue;
  const id=String(selected[0].strava_id);
  used.set(id,(used.get(id)||0)+1);
  pairs.push({key,id,a,precise:precise.length===1});
 }
 return pairs.filter(p=>keys.get(p.key)===1&&(used.get(p.id)===1||
   (p.precise&&pairs.filter(q=>q.id===p.id&&q.precise).length===1&&!pairs.some(q=>q!==p&&q.id===p.id&&q.a.strava_id))));
}
function overlappingRide(a,b){
 return a!==b&&a.date?.includes('T')&&b.date?.includes('T')&&Math.abs(Date.parse(a.date)-Date.parse(b.date))<=60000&&
 a.moving_s>=900&&Math.abs(a.moving_s-b.moving_s)<60&&Math.abs(a.distance_km/b.distance_km-1)<.005;

}
function storedRideMarks(a,saved){
 const row=saved[activityNoteKey(a)],marks=row?.rideMarks;
 return marks?.version===1&&String(a.strava_id||row.strava_id)===marks.id?marks.times:null;
}
let rideReviewRunning=false;
async function reviewRideMarks(distances,report){
 if(rideReviewRunning)return;
 rideReviewRunning=true;
 const source=DATA.activities,rides=source.filter(a=>a.sport==='Ride'&&a.distance_km>=.995&&a.source!=='Manual');
 const fingerprint=rows=>JSON.stringify(rows.map(a=>[activityNoteKey(a),a.strava_id||'']).sort());
 const before=fingerprint(source);
 const check=()=>{if(source!==DATA.activities||before!==fingerprint(DATA.activities)||!document.body.classList.contains('authenticated'))throw Error('El historial ha cambiado. Vuelve a revisar.')};
 async function get(url){
  const res=await fetch(url),body=await res.json();check();
  if(!res.ok){if(res.status===404)return null;throw Error(body.error||'No se pudo leer Strava.')}
  return body;
 }
 try{
  await window.flushAthleteStateSync();check();
  report('Consultando '+rides.length+' actividades de bici…');
  const start=Math.min(...rides.map(a=>Date.parse(a.date.slice(0,10))).filter(Number.isFinite));
  if(!Number.isFinite(start))return 'Sin actividades de bici que revisar.';
  const data=await get('/api/strava/activity-match?review=ride-records&after='+Math.floor(start/1000-172800));
  if(!Array.isArray(data?.rides))throw Error('No se pudo leer el historial de Strava.');
  const pairs=matchRecordRides(rides,data.rides,readStravaActivitySummaries(),JSON.parse(localStorage.getItem('athleteStravaActivityMatchesV1')||'{}'));
  let added=0,existing=0,missing=0;
  for(const [i,{a,id,key}] of pairs.entries()){
   const stored=readStravaActivitySummaries(),prior=storedRideMarks(a,stored);
   if(prior&&(stored[key]?.rideMarks?.pauses||distances.every(k=>k>a.distance_km||prior[k]))){existing++;continue}
   report('Revisando '+(i+1)+' de '+pairs.length+' · '+added+' recuperadas');
   const body=await get('/api/strava/activity/'+id+'/streams?review=ride-records');
   const samples=body?.samples;
   if(!Array.isArray(samples)||samples.length<10){missing++;continue}
   const ranks=effortRanks([{...a,strava_id:id,samples}],'Ride',distances);
   const times={};
   for(const k of distances){const hit=ranks[k][0];if(hit&&!hit.full)times[k]=hit.value}
   if(!Object.keys(times).length){missing++;continue}
   check();
   const saved=readStravaActivitySummaries();
   const merged={...saved,[key]:{...saved[key],strava_id:id,rideMarks:{version:1,id,pauses:true,times:{...prior,...times}}}};
   localStorage.setItem('athleteStravaActivitySummariesV1',JSON.stringify(merged));cachedStravaActivitySummaries=merged;
   added++;
   if(added%8===0)await window.flushAthleteStateSync();
  }
  await window.flushAthleteStateSync();check();
  const rest=rides.filter(a=>!pairs.some(p=>p.a===a));
  const overlap=rest.filter(a=>pairs.some(p=>overlappingRide(a,p.a))).length;
  return added+' recuperadas · '+existing+' ya revisadas · '+missing+' sin parciales válidos · '+overlap+' solapadas · '+(rest.length-overlap)+' sin coincidencia única '+rest.filter(a=>!pairs.some(p=>overlappingRide(a,p.a))).map(a=>a.date.slice(0,10)).join(', ')+' · '+source.length+' actividades, sin cambios de identificadores.';
 }finally{rideReviewRunning=false}
}

// This pass only fills gaps on a unique existing Strava ID. Never change note keys or create rows.
function patchStravaMetrics(saved,incoming,activeIds){
 const unique=rows=>{
  const byId=new Map();
  for(const a of rows){
   const id=String(a.strava_id||'');
   if(id)byId.set(id,byId.has(id)?null:a);
  }
  return byId;
 };
 const source=unique(incoming),local=unique(saved);
 let fields=0,count=0,matched=0;
 const metrics=['avg_hr','max_hr','avg_speed_mps','avg_pace_min_km','avg_cadence','avg_power_w','calories','elevation_m','elapsed_s'];
 for(const [id,row] of local){
  const fresh=source.get(id);
  if(!activeIds.has(id)||!fresh||!row||row.source!=='Strava'||row.sport!==fresh.sport||
     !row.date||row.date.slice(0,10)!==fresh.date?.slice(0,10))continue;
  matched++;
  const before=fields;
  for(const key of metrics){
   const v=fresh[key];
   if(!(Number(row[key])>0)&&Number.isFinite(v)&&v>0){row[key]=v;fields++}
  }
  if(!row.summary_polyline&&fresh.summary_polyline&&!row.route?.length){
   row.summary_polyline=fresh.summary_polyline;fields++;
  }
  if(fields>before)count++;
 }
 return {fields,count,matched};
}
// Migrated rows may have a local key and a previously verified Strava association.
// Work on copies so the original ID, session notes and deletion keys never move.
function historyLinks(rows,active,lookup){
 // The stream cache can add a Strava ID to the in-memory view only.
 const stableKey=r=>r.local_id?'local:'+r.local_id:activityDeleteKey(r);
 const localKeys=new Set(active.map(stableKey)),seen=new Set(),duplicates=new Set();
 const pairs=[];
 for(const record of rows){
  if(record.source==='Manual')continue;
  const ids=new Set([record.strava_id,...lookup(record)].filter(Boolean).map(String));
  if(ids.size!==1)continue;
  const [id]=ids;
  if(seen.has(id))duplicates.add(id);
  seen.add(id);
  if(!localKeys.has(stableKey(record)))continue;
  pairs.push({record,id});
 }
 return pairs.filter(pair=>!duplicates.has(pair.id));
}
async function fillStravaHistory(){
 await window.flushAthleteStateSync();
 const response=await fetch('/api/strava/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({after:0})});
 const data=await response.json();
 if(!response.ok||!Array.isArray(data.activities))throw Error(data.error||'No se pudo leer Strava.');
 const snapshot=localStorage.getItem('athleteLocalActivitiesV1');
 const rows=readSavedActivities(),known=readStravaActivitySummaries(),matches=JSON.parse(localStorage.getItem('athleteStravaActivityMatchesV1')||'{}');
 const links=historyLinks(rows,DATA.activities,r=>{
   const k=activityNoteKey(r);return [matches[k],known[k]?.strava_id,known[k]?.rideMarks?.id];
 });
 const index=new Map();
 for(const a of data.activities){
  const id=String(a.strava_id);
  index.set(id,index.has(id)?null:a);
 }
 const todo=links.filter(({record:r,id})=>{
  const a=index.get(id);
  return a&&r.date&&a.date&&a.sport===r.sport&&a.date.slice(0,10)===r.date.slice(0,10);
 }).sort((x,y)=>y.record.date.localeCompare(x.record.date));
 let fields=0,lookups=0,paused=false;
 const changed=new Set();
 const add=(record,id,remote)=>{
  const copy={...record,source:'Strava',strava_id:id};
  const result=patchStravaMetrics([copy],[remote],new Set([id]));
  if(result.fields){
   for(const key of Object.keys(copy))if(key!=='source'&&key!=='strava_id'&&copy[key]!==record[key])record[key]=copy[key];
   fields+=result.fields;changed.add(id);
  }
 };
 for(const {record,id} of todo)add(record,id,index.get(id));
 const pending=todo.filter(({record:r})=>(!r.calories||!(r.samples?.length>=2))&&!r.stravaDetailCheckedAt);
 for(const {record,id} of pending.slice(0,12)){
  document.getElementById('strava-feedback').textContent='Consultando detalles · '+(lookups+1)+' de '+Math.min(12,pending.length);
  try{
   const res=await fetch('/api/strava/activity/'+encodeURIComponent(id)+'/streams');
   if(!res.ok){paused=true;break}
   const info=await res.json(),a=info.summary;
   if(!a||String(a.strava_id)!==id||a.sport!==record.sport||a.date?.slice(0,10)!==record.date.slice(0,10))continue;
   add(record,id,a);
   if(!(record.samples?.length>=2)&&Array.isArray(info.samples)&&info.samples.length>=2){
    record.samples=compactStreamSamples(info.samples,300);record.sample_count=record.samples.length;
    fields++;changed.add(id);
   }
   record.stravaDetailCheckedAt=Date.now();
   lookups++;
  }catch{paused=true;break}
 }
 if(changed.size||lookups){
  if(snapshot!==localStorage.getItem('athleteLocalActivitiesV1'))throw Error('El historial cambió durante la revisión. Vuelve a intentarlo.');
  localStorage.setItem('athleteLocalActivitiesV1',JSON.stringify(rows));
  await window.flushAthleteStateSync();
 }
 return {fields,count:changed.size,matched:todo.length,lookups,paused,pending:pending.length-lookups};
}
if(typeof module!=='undefined')module.exports.patchStravaMetrics=patchStravaMetrics;

if(typeof document!=='undefined') (function navigation(){
 const dialog=document.getElementById('quick-find');
 if(!dialog)return;
 const field=dialog.querySelector('input'),list=dialog.querySelector('.find-results');
 const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const links=[...document.querySelectorAll('.sidebar .nav button[data-page]:not([data-page="nutrition"])')];
 const aliases={add:'strava sincronizar importar',training:'hoy plan coach fuerza',overview:'inicio año calendario',project:'duatlón carrera race center',heart:'frecuencia pulso ritmos'};
 function results(){
  list.replaceChildren();
  const q=fold(field.value.trim()),match=s=>q.split(/\s+/).every(w=>fold(s).includes(w));
  function option(name,meta,icon,go){
   const button=document.createElement('button'),label=document.createElement('span'),hint=document.createElement('small');
   button.type='button';button.innerHTML=icon;label.textContent=name;hint.textContent=meta;button.append(label,hint);
   button.onclick=()=>{dialog.close();go()};list.append(button);
  }
  for(const link of links){
   const id=link.dataset.page;
   if(!q&&!['training','activities','add'].includes(id))continue;
   if(match(link.textContent+' '+(aliases[id]||'')))option(link.textContent.trim(),'↗',link.querySelector('.ico').outerHTML,()=>link.click());
  }
  const heading=document.createElement('h3');heading.textContent=q?'Actividades':'Últimas actividades';
  const hits=[];
  for(const row of DATA.activities){
   const date=String(row.date||'').slice(0,10),title=activityDisplayName(row);
   if(!match([date,title,row.description,sportName(row.sport),row.sport].join(' ')))continue;
   hits.push({row,title,date});if(hits.length===(q?20:5))break;
  }
  if(hits.length)list.append(heading);
  for(const {row,title,date} of hits){
   option(row.description||title,date.split('-').reverse().join('/'),'<span class="ico" style="color:'+sportColor(row.sport)+'">'+(sportIcons[row.sport]||sportIcons.Workout||'')+'</span>',()=>{
    navTo('activities');const i=DATA.activities.indexOf(row);if(i>=0)showActivity(i);
   });
  }
  if(!list.children.length)list.textContent='Sin resultados. Prueba con un deporte o una fecha.';
  list.scrollTop=0;
 }
 function show(){field.value='';results();dialog.showModal();field.focus()}
 document.querySelector('.quick-open').onclick=show;
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
 field.oninput=results;
 document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&document.body.classList.contains('authenticated')&&!document.querySelector('dialog[open]')){
   e.preventDefault();show();
  }
 });
 dialog.onkeydown=e=>{
  const opts=[...list.querySelectorAll('button')],i=opts.indexOf(document.activeElement);
  if(e.key==='Enter'&&e.target===field){e.preventDefault();opts[0]?.click()}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();(e.key==='ArrowUp'?(opts[i-1]||field):(opts[i+1]||field)).focus();
  }
 };
 document.addEventListener('click',e=>{
  const day=e.target.closest('[data-open-day]');
  if(day)openCalendarDay(day.dataset.openDay,day.closest('.page').id);
 });
 window.paintSyncStamp=()=>{
  const stamp=document.getElementById('sync-stamp');
  let rec;try{rec=JSON.parse(localStorage.getItem('athleteStravaSyncLogV1'))}catch{}
  const d=new Date(rec?.at);
  const label=rec?.ok&&Number.isFinite(+d)?d.toLocaleString('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):rec?'Revisar':'Conectar';
  stamp.textContent=label;stamp.parentElement.dataset.state=rec?.ok?'ok':rec?'error':'';
  stamp.parentElement.title='Strava · '+label+' · Abrir sincronización';
 };
 for(const button of document.querySelectorAll('.mobile-more-panel button')){
  const link=links.find(b=>b.dataset.page===button.dataset.page);
  if(link)button.querySelector('span').replaceWith(link.querySelector('.ico').cloneNode(true));
 }
 if(!/Mac|iPhone|iPad/.test(navigator.platform))document.querySelector('.quick-open kbd').textContent='Ctrl K';
})();

function reportDate(day,offset){
 const date=new Date(day+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()+offset);
 return date.toISOString().slice(0,10);
}
function reportMonday(day){
 return reportDate(day,-((new Date(day+'T12:00:00Z').getUTCDay()+6)%7));
}
function weeklyReportData(start,today,activities,notes,weeks){
 const end=reportDate(start,6),cut=end<today?end:today;
 const day=a=>String(a.date||'').slice(0,10);
 const seen=new Set(),from=reportDate(start,-7);
 const unique=activities.filter(a=>{
  if(day(a)<from||day(a)>cut)return false;
  const id=String(a.strava_id||a.id||activityNoteKey(a));
  if(seen.has(id))return false;
  seen.add(id);return true;
 });
 const rows=unique.filter(a=>day(a)>=start),previous=unique.filter(a=>day(a)<=reportDate(cut,-7));
 const seconds=items=>items.reduce((n,a)=>n+(Number(a.moving_s)||Number(a.moving_min)*60||Number(a.elapsed_s)||0),0);
 const bySport=[...new Set(rows.map(a=>a.sport||'Workout'))].map(sport=>{
  const list=rows.filter(a=>(a.sport||'Workout')===sport);
  return {sport,count:list.length,seconds:seconds(list),km:list.reduce((n,a)=>n+(Number(a.distance_km)||0),0)};
 }).sort((a,b)=>b.seconds-a.seconds);
 const ratings=effectiveFitnessNotes(rows,notes);
 const effort=a=>Number(ratings[activityNoteKey(a)]?.effort);
 const missing=rows.filter(a=>!(effort(a)>=1&&effort(a)<=10));
 const hard=rows.filter(a=>effort(a)>=8&&effort(a)<=10).length;
 const plansFor=date=>Object.values(weeks.find(w=>w.week===date)?.plans||{}).filter(p=>p.key>=date&&p.key<=reportDate(date,6)&&!p.unavailable).map(enduranceOnlyPlan).filter(p=>p.sports.length).sort((a,b)=>a.key.localeCompare(b.key));
 const plans=plansFor(start),states=trainingAdherence(plans,rows,cut);
 const days=Array.from({length:7},(_,i)=>{
  const key=reportDate(start,i),plan=states.find(p=>p.key===key),actual=rows.filter(a=>day(a)===key);
  const review=notes['plan:'+key]||{};
  let status='Libre';
  if(plan){
   status=key>cut?'Previsto':review.outcome==='skipped'?'No realizada':review.outcome==='partial'?'Modificada':review.outcome==='followed'?'Confirmada':!plan.missing.length?'Registrado':plan.matched.length?'Parcial':key===today?'Pendiente':'Sin registro';
  }else if(actual.length)status='Actividad';
  else if(!weeks.some(w=>w.week===start))status='—';
  return {key,plan,status,count:actual.length,seconds:seconds(actual),signal:key<=cut?review.training_signal:null};
 });
 const due=days.filter(d=>d.plan&&d.key<=cut);
 const covered=due.filter(d=>['Registrado','Confirmada'].includes(d.status)).length;
 const nextStart=reportDate(start,7),next=plansFor(nextStart);
 const upcoming=next.filter(p=>p.key>=today);
 const priority=upcoming.find(p=>p.duration==='Competición')||upcoming.find(p=>p.sports.length>1)||upcoming.find(p=>p.segments?.some(s=>s.effort>=7))||upcoming[0];
 return {start,end,cut,days,bySport,hard,missing,covered,due:due.length,next,nextStart,priority,active:days.filter(d=>d.count).length,count:rows.length,seconds:seconds(rows),prior:seconds(previous),hasPlan:weeks.some(w=>w.week===start)};
}
if(typeof document!=='undefined'&&document.getElementById('week-report'))(function(){
 const host=document.getElementById('week-report'),body=host.querySelector('section');
 let weeks=[],selected='',last='',pending=false;
 const madrid=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
 const date=k=>new Date(k+'T12:00:00Z').toLocaleDateString('es-ES',{day:'numeric',month:'short',timeZone:'Europe/Madrid'});
 const time=s=>{const m=Math.round(s/60);return m<60?m+' min':Math.floor(m/60)+' h '+m%60+' min'};
 function draw(){
  const today=madrid(),mon=reportMonday(today),sunday=today===reportDate(mon,6);
  if(last!==today){
   selected=sunday?mon:reportDate(mon,-7);
   if(sunday)host.open=true;
   last=today;
  }
  const r=weeklyReportData(selected,today,DATA.activities,readActivityNotes(),weeks);
  host.querySelector('summary span').textContent=(selected===mon?(sunday?'Domingo · ':'En curso · '):'')+date(selected)+' – '+date(r.cut);
  host.querySelector('summary b').textContent=r.count?time(r.seconds)+' · '+r.active+(r.active===1?' día activo':' días activos'):'Sin actividades registradas';
  const delta=Math.round((r.seconds-r.prior)/60);
  const label={Run:'Carrera',Ride:'Bici','Weight Training':'Fuerza',Workout:'Entrenamiento'};
  const alert=r.days.filter(d=>['pain','fatigue'].includes(d.signal)).at(-1);
  const p=r.priority;
  const first=DATA.activities.reduce((k,a)=>a.date&&a.date.slice(0,10)<k?a.date.slice(0,10):k,reportDate(mon,-7));
  body.innerHTML=`<div class="wr-tools"><button data-shift="-7" aria-label="Semana anterior" ${selected<=first?'disabled':''}>←</button><strong>${date(selected)} – ${date(r.end)} · ${r.end.slice(0,4)}</strong><button data-shift="7" aria-label="Semana siguiente" ${selected===mon?'disabled':''}>→</button><button data-shift="0">Esta semana</button></div>
  <div class="wr-grid"><div><small>TIEMPO EN MOVIMIENTO</small><h3>${time(r.seconds)}</h3>
  <p>${r.prior&&r.count?(delta?time(Math.abs(delta)*60)+(delta>0?' más':' menos'):'Mismo tiempo')+' que los mismos días de la semana anterior':'Sin registros suficientes para comparar'}</p>
  ${r.bySport.map(s=>`<div class="wr-sport" style="--ink:${sportColor(s.sport)}"><strong>${esc(label[s.sport]||s.sport)} · ${s.count}</strong><span>${s.km?s.km.toLocaleString('es-ES',{maximumFractionDigits:1})+' km · ':''}${time(s.seconds)}</span><i style="width:${100*s.seconds/(r.seconds||1)}%"></i></div>`).join('')}</div>
  <div><small>PLAN DE CARRERA Y BICI</small><h3>${r.due?r.covered+' de '+r.due+' días cubiertos':r.hasPlan?'Sin cardio previsto hasta hoy':pending?'Consultando plan…':'Sin plan disponible'}</h3>
  <div class="wr-strip">${r.days.map((d,i)=>`<button ${d.count?'data-open-day="'+d.key+'"':'disabled'} title="${esc(d.plan?.title||d.status)}" aria-label="${date(d.key)} · ${d.status} · ${d.count} sesiones" class="${d.count?'has':''}"><span>${'LMXJVSD'[i]}</span><b>${+d.key.slice(-2)}</b><span>${d.count?time(d.seconds):'—'}</span></button>`).join('')}</div>
  <p>${r.due?'Cuenta si registraste los deportes previstos ese día o confirmaste la sesión.':''}</p>
  ${r.days.filter(d=>d.plan&&d.key<=r.cut&&!['Registrado','Confirmada'].includes(d.status)).map(d=>`<p>${date(d.key)} · ${esc(d.plan.title)} · <strong>${d.status}</strong></p>`).join('')}
  </div></div>
  <div class="wr-grid"><div><small>ESFUERZO Y SENSACIONES</small><h3>${r.count-r.missing.length} de ${r.count} valoradas</h3>
  ${r.count>r.missing.length?`<p>${r.hard} con esfuerzo de 8/10 o más.</p>`:''}
  ${alert?`<p>${date(alert.key)} · Anotaste ${alert.signal==='pain'?'molestias':'fatiga'}. Revisa cómo te encuentras antes del siguiente bloque intenso.</p>`:''}
  ${r.missing.length?`<p>Falta valorar</p>${[...new Set(r.missing.map(a=>a.date.slice(0,10)))].sort().map(k=>`<button data-open-day="${k}">${date(k)} ↗</button>`).join('')}`:''}</div>
  <div><small>SEMANA DEL ${date(r.nextStart).toUpperCase()}</small><h3>${p?esc(p.title):r.next.length?'Plan de esa semana':'Consulta tu proyecto'}</h3>
  ${p?`<p>${date(p.key)} · ${esc(p.duration||'Sesión clave')}</p>`:''}
  ${r.next.length?`<p>${r.next.filter(d=>d.sports.includes('Run')).length} días de carrera · ${r.next.filter(d=>d.sports.includes('Ride')).length} de bici</p>`:''}
  <button data-product-goto="${r.nextStart===mon?'training':'project'}">${r.nextStart===mon?'Ver entrenamiento':'Ver mi proyecto'} →</button></div></div>`;
 }
 host.addEventListener('click',e=>{
  const btn=e.target.closest('[data-shift]');if(!btn)return;
  selected=+btn.dataset.shift?reportDate(selected,+btn.dataset.shift):reportMonday(madrid());
  draw();body.querySelector(`[data-shift="${btn.dataset.shift}"]`)?.focus({preventScroll:true});
 });
 window.refreshReport=draw;
 window.reportProgram=(data,busy=false)=>{weeks=data;pending=busy;draw()};
 const rollover=()=>{if(!document.hidden&&host.closest('.page.active')&&last!==madrid()){draw();renderTrainingDashboard()}};
 document.addEventListener('visibilitychange',rollover);
 setInterval(rollover,60000);
})();

function installPaceGuide(hero,seconds,target,clock){
 const left=document.createElement('div'),guide=document.createElement('section');
 left.className='pace-main';guide.className='pace-guide';
 const trio=hero.querySelector('.timeTrio');
 for(const n of [...hero.children])if(n!==trio&&n.tagName!=='svg')left.append(n);
 hero.querySelector('svg')?.remove();
 hero.prepend(left);trio.before(guide);
 guide.innerHTML=`<small>Parciales a ritmo constante</small><div class="pace-point"><strong></strong><output aria-live="polite"></output></div><input type="range" min="1" max="10" value="5" aria-label="Kilómetro de paso"><div class="pace-scale"><span>1 km</span><span>10 km</span></div><p></p>`;
 const range=guide.querySelector('input');
 range.oninput=()=>{
  const km=+range.value;
  guide.querySelector('strong').textContent='Km '+km;
  guide.querySelector('output').textContent=clock(seconds*km/10);
  range.style.setProperty('--pos',(km-1)*100/9+'%');
  guide.querySelector('p').textContent='Paso para tu meta · '+clock(target*km);
 };
 range.oninput();
}

function applyNightMap(map){
 for(const l of map.getStyle().layers){
  const water=/water|river|ocean/i.test(l.id),road=/highway|motorway|primary|trunk/i.test(l.id);
  if(l.type==='background')map.setPaintProperty(l.id,'background-color','#05070a');
  if(l.type==='fill')map.setPaintProperty(l.id,'fill-color',water?'#0c2232':/park|wood|grass/.test(l.id)?'#0b1917':/building/.test(l.id)?'#191d24':'#090c11');
  if(l.type==='line')map.setPaintProperty(l.id,'line-color',water?'#163044':road?'#505867':'#262d36');
  if(l.type==='symbol'&&l.layout?.['text-field']){
   map.setPaintProperty(l.id,'text-color','#a0acbc');
   map.setPaintProperty(l.id,'text-halo-color','#080b10');
  }
 }
}

// Timed tracks contain latitude, longitude, elapsed seconds and cumulative metres.
function validTrack(track){
 return Array.isArray(track)&&track.length>2&&track.every((p,i)=>Array.isArray(p)&&p.length===4&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180&&(!i||p[2]>track[i-1][2]&&p[3]>=track[i-1][3]));
}
function trackPoint(track,m){
 if(m<track[0][3]||m>track.at(-1)[3])return null;
 let lo=0,hi=track.length-1;
 while(lo+1<hi){const j=(lo+hi)>>1;if(track[j][3]<m)lo=j;else hi=j}
 const a=track[lo],b=track[hi],width=b[3]-a[3];
 if(width>90||b[2]-a[2]>45&&width>15)return null;
 const f=width?(m-a[3])/width:0;
 return a.map((v,i)=>v+(b[i]-v)*f);
}
function segmentSlice(track,start,length){
 const count=Math.ceil(length/20),points=[];
 for(let i=0;i<=count;i++){
  const p=trackPoint(track,start+i*length/count);
  if(!p)return null;
  points.push(p);
 }
 const seconds=points.at(-1)[2]-points[0][2];
 return seconds>0?{points,start,length,seconds}:null;
}
function nearbyStarts(track,latitude){
 const scale=Math.max(.001,Math.cos(latitude*Math.PI/180)),grid=new Map();
 const cell=p=>[Math.floor(p[0]*5000),Math.floor(p[1]*scale*5000)];
 // Each cell spans about 22 m. Only search neighbouring cells, even on long rides.
 for(let m=track[0][3];m<=track.at(-1)[3]-500;m+=5){
  const p=trackPoint(track,m);
  if(!p)continue;
  const key=cell(p).join(',');
  if(!grid.has(key))grid.set(key,[]);
  grid.get(key).push(m);
 }
 return p=>{
  const [x,y]=cell(p),starts=[];
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
   const list=grid.get(i+','+j);if(list)starts.push(...list);
  }
  return starts;
 };
}
function sharedSection(track,candidate,length,nearby){
 const first=Math.ceil(track[0][3]/50)*50;
 for(const len of new Set([length,500])){
  for(let start=first;start<=track.at(-1)[3]-len;start+=50){
   const p=trackPoint(track,start);
   if(!p)continue;
   const starts=nearby(p);
   if(!starts.length)continue;
   const section=segmentSlice(track,start,len);
   if(section&&compareSegment(section,candidate,starts))return section;
  }
 }
 return null;
}
function compareSegment(ref,track,starts=nearbyStarts(track,ref.points[0][0])(ref.points[0])){
 const origin=ref.points[0],scale=Math.cos(origin[0]*Math.PI/180);
 const metres=(a,b)=>111195*Math.hypot(a[0]-b[0],scale*(a[1]-b[1]));
 let best=null,score=Infinity;
 // Search in the recorded direction. Endpoints alone can match different streets.
 for(const start of starts){
  const p=trackPoint(track,start);
  if(!p||metres(origin,p)>18)continue;
  const end=trackPoint(track,start+ref.length);
  if(!end||metres(ref.points.at(-1),end)>18)continue;
  const candidate=segmentSlice(track,start,ref.length);
  if(!candidate)continue;
  const gaps=candidate.points.map((q,i)=>metres(ref.points[i],q));
  const avg=gaps.reduce((a,b)=>a+b,0)/gaps.length;
  if(gaps.at(-1)>18||Math.max(...gaps)>32||avg>13)continue;
  if(avg<score){score=avg;best=candidate}
 }
 return best;
}
function showSegmentOnMap(points,fit=false){
 const map=activityRouteMaps.get(document.getElementById('activity-route-canvas'));
 if(!map?.getSource('activity-route'))return;
 const geo={type:'FeatureCollection',features:points?[routeGeoJSON(points).features[0]]:[]};
 if(map.getSource('personal-section'))map.getSource('personal-section').setData(geo);
 else if(points){
  map.addSource('personal-section',{type:'geojson',data:geo});
  map.addLayer({id:'personal-section',type:'line',source:'personal-section',paint:{'line-color':'#bdff68','line-width':7},layout:{'line-cap':'round','line-join':'round'}});
 }
 if(fit&&points)fitActivityRoute(map,points);
}
function prepareSegments(a){
 const host=document.getElementById('segment-board');
 if(host.session===a&&!host.hidden)return;
 host.session=a;host.replaceChildren();host.hidden=true;
 showSegmentOnMap(null);
 if(!['Ride','Run'].includes(a.sport)||!a.strava_id||!a.route?.length||!(a.distance_km>=.5))return;
 host.hidden=false;
 host.innerHTML=`<header><div><small>SEGMENTOS PERSONALES</small><h2>Compara un tramo</h2></div><button type="button">Elegir tramo →</button></header><section aria-live="polite"></section>`;
 const trigger=host.querySelector('button'),area=host.querySelector('section');
 const tracks=new Map();
 async function getTrack(row){
  const id=String(row.strava_id);
  if(tracks.has(id))return tracks.get(id);
  const response=await fetch('/api/strava/activity/'+encodeURIComponent(id)+'/streams?review=segment');
  if(!response.ok)throw Error(response.status===429?'Strava ha limitado las consultas. Inténtalo más tarde.':'No se pudo leer el recorrido. Revisa tu conexión con Strava.');
  const {track}=await response.json();
  if(!validTrack(track))throw Error('Esta actividad no tiene posiciones GPS sincronizadas con el tiempo y la distancia.');
  if(tracks.size>=6)tracks.delete(tracks.keys().next().value);tracks.set(id,track);return track;
 }
 const kms=m=>(m/1000).toLocaleString('es-ES',{maximumFractionDigits:2})+' km';
 const pace=s=>a.sport==='Ride'?(3.6*s.length/s.seconds).toFixed(1).replace('.',',')+' km/h':activityClock(s.seconds*1000/s.length/60)+' /km';
 const duration=s=>activityClock(s.seconds/60);
 trigger.onclick=async()=>{
  trigger.disabled=true;area.textContent='Leyendo los tiempos del GPS…';
  let track;
  try{track=await getTrack(a)}catch(e){area.textContent=e.message;trigger.disabled=false;return}
  if(!area.isConnected)return;
  const first=Math.ceil(track[0][3]/50)*50,last=track.at(-1)[3];
  const sizes=[500,1000,2000,5000,10000].filter(n=>n<=last-first);
  if(!sizes.length){area.textContent='Se necesitan al menos 500 m con GPS.';return}
  trigger.hidden=true;
  const ids=new Set([String(a.strava_id)]);
  const known=readStravaActivitySummaries();
  let links={};try{links=JSON.parse(localStorage.getItem('athleteStravaActivityMatchesV1')||'{}')||{}}catch{}
  const options=DATA.activities.map(b=>{
   const k=activityNoteKey(b),record=known[k];
   return {...b,strava_id:b.strava_id||links[k]||record?.strava_id||record?.rideMarks?.id,has_gps:b.has_gps??record?.has_gps};
  }).filter(b=>{
   if(b.sport!==a.sport||b.date===a.date||!b.strava_id||ids.has(String(b.strava_id))||b.has_gps===false||b.distance_km<.5)return false;
   ids.add(String(b.strava_id));return true;
  });
  area.innerHTML=`<div class="sg-pick"><label>Longitud<select>${sizes.map(m=>`<option value="${m}">${kms(m)}</option>`).join('')}</select></label><label><output></output><input type="range" step="50" min="${first}" value="${first}" aria-label="Inicio del tramo"></label></div><div class="sg-current"></div><div class="sg-select"><label>Otra actividad de Strava<select>${options.map((b,i)=>`<option value="${i}">${esc(dateLabel(b.date))} · ${kms(b.distance_km*1000)} · ${esc(b.name||b.description||activityDisplayName(b)).slice(0,60)}</option>`).join('')}</select></label><button type="button">Comparar</button></div><div class="sg-results"></div><p>Tiempo transcurrido, incluidas las paradas. Coincidencias GPS aproximadas en el mismo sentido.</p>`;
  const [length,other]=area.querySelectorAll('select'),slider=area.querySelector('input'),compare=area.querySelector('button'),results=area.querySelector('.sg-results');
  length.value=String(sizes.includes(1000)?1000:500);
  let ref,version=0;
  function refresh(){
   version++;results.replaceChildren();
   slider.max=first+Math.floor((last-first-Number(length.value))/50)*50;
   const start=Number(slider.value),len=+length.value;
   area.querySelector('output').textContent=kms(start)+' → '+kms(start+len);
   ref=segmentSlice(track,start,len);
   showSegmentOnMap(ref?.points);
   const current=area.querySelector('.sg-current');
   current.innerHTML=ref?`<span>Tu paso</span><strong>${duration(ref)}</strong><span>${pace(ref)}</span><button type="button">Ver en mapa ↑</button>`:'Faltan puntos GPS. Prueba otro tramo.';
   if(ref)current.querySelector('button').onclick=()=>{showSegmentOnMap(ref.points,true);document.getElementById('activity-route-card').scrollIntoView({block:'center'})};
   compare.disabled=other.disabled||!ref||!options.length;
   if(!options.length)results.textContent='No hay otra actividad vinculada de este deporte.';
  }
  slider.oninput=length.onchange=refresh;refresh();
  const matches=new Map();
  compare.onclick=async()=>{
   const row=options[+other.value],token=version;
   compare.disabled=true;other.disabled=true;
   results.querySelector('p')?.remove();const note=document.createElement('p');results.prepend(note);note.textContent='Buscando el mismo recorrido…';
   try{
    const candidate=await getTrack(row);
    if(token!==version||!area.isConnected)return;
    const nearby=nearbyStarts(candidate,ref.points[0][0]);
    const match=compareSegment(ref,candidate,nearby(ref.points[0]));
    if(!match){
     const shared=sharedSection(track,candidate,ref.length,nearby);
     note.textContent=shared?'Este tramo no coincide. Hay otro en común. ':'No se ha encontrado un tramo fiable de al menos 500 m en el mismo sentido.';
     if(shared){
      const jump=document.createElement('button');jump.type='button';
      jump.textContent='Comparar '+kms(shared.start)+' → '+kms(shared.start+shared.length);
      jump.onclick=()=>{
       length.value=String(shared.length);matches.clear();refresh();
       slider.value=String(shared.start);other.value=String(options.indexOf(row));refresh();compare.click();
      };
      note.append(jump);
     }
     return;
    }
    matches.set(row,match);
    results.replaceChildren();
    for(const [b,s] of [...matches].sort((a,b)=>a[1].seconds-b[1].seconds)){
     const diff=Math.round(ref.seconds)-Math.round(s.seconds);
     const line=document.createElement('div');line.className='sg-current';
     line.innerHTML=`<span>${esc(dateLabel(b.date))}</span><strong>${duration(s)}</strong><span>${pace(s)}</span><b>${diff===0?'Mismo tiempo':Math.abs(diff)+' s '+(diff>0?'más rápido':'más lento')+' ese día'}</b>`;
     results.append(line);
    }
   }catch(e){note.textContent=e.message}
   finally{other.disabled=false;compare.disabled=!ref}
  };
  const clear=()=>matches.clear();
  slider.addEventListener('input',clear);length.addEventListener('change',clear);
 };
}
