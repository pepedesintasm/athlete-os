/* Transparent training doses, not a physiological fitness estimate. */
function trainingPrescription(plans, activities, todayKey, manualKeys=[], goals={}){
 const day=s=>Date.parse(String(s).slice(0,10)+'T12:00:00Z')/86400000,today=day(todayKey),seen=new Set();
 const rows=(activities||[]).filter(a=>{const d=day(a.date),id=String(a.strava_id||a.id||[a.date,a.sport,a.moving_s,a.distance_km].join('|'));if(!Number.isFinite(d)||d>today||d<=today-28||seen.has(id))return false;seen.add(id);return true;});
 const runs=rows.filter(a=>a.sport==='Run'&&Number(a.moving_s)>0),durations=runs.map(a=>Number(a.moving_s)/60).sort((a,b)=>a-b);
 const median=durations.length?durations[Math.floor(durations.length/2)]:null;
 const frequency=runs.length/4,ready=runs.length>=10,weeklyMinutes=Math.round(durations.reduce((a,b)=>a+b,0)/4);
 const raceDate=goals.date||'2027-02-07',days=day(raceDate)-today,phase=days>=0&&days<=7?'Puesta a punto':days>7&&days<=35?'Preparación específica':'Construcción de base';
 const taper=days>=0&&days<=7;
 const easy=taper?15:Math.max(15,Math.min(40,Math.round(((median||25)-10)/5)*5));
 const work=taper?6:ready?Math.min(15,Math.max(8,Math.floor((median||30)*.3))):6;
 const doseWhy=median?`Dosis basada en ${runs.length} carreras de 28 días; tu sesión central dura ${Math.round(median)} min.`:'Sin suficientes carreras: empezamos con una dosis introductoria y esfuerzo percibido.';
 const result=plans.map(p=>{
  const copy={...p,groups:JSON.parse(JSON.stringify(p.groups||[]))};
  if(p.key<todayKey||manualKeys.includes(p.key)||p.adaptation==='Ajustado con tu actividad real')return copy;
  copy.groups=copy.groups.map(g=>{
   const title=g.title.toLowerCase();
   if(/series|interval/.test(title)&&!/aplazada/.test(title))return {...g,items:[['Preparar','10 min fáciles + 3 progresivos de 15 s, recuperando 45 s'],['Trabajo',`${Math.max(3,Math.floor(work/2))} × 2 min · esfuerzo 7/10, repetible`],['Recuperar','2 min de trote entre repeticiones'],['Terminar','8 min fáciles']],intent:'Economía y velocidad controlada para tu 10K.',success:'Última repetición tan controlada como la primera. Si pierdes técnica, termina el bloque.',basis:doseWhy};
   if(/tempo/.test(title))return {...g,title:ready&&!taper?g.title:'Rodaje fácil · consolidación',items:ready&&!taper?[['Preparar','10 min fáciles'],['Trabajo',`2 × ${Math.max(5,Math.floor(work/2))} min · esfuerzo 6–7/10`],['Recuperar','3 min suaves entre bloques'],['Terminar','8 min fáciles']]:[['Duración',`${easy+10} min fáciles · conversación completa`],['Intensidad','3/10; hoy construimos frecuencia antes de añadir otra sesión exigente']],intent:ready&&!taper?'Sostener el esfuerzo del 10K sin correr cada día a ritmo de competición.':'Consolidar frecuencia de carrera.',success:'Acaba con margen. El objetivo de 4:40/km no se usa como ritmo obligatorio.',basis:doseWhy};
   if(/rodaje|z2/.test(title)&&!/adaptaci/.test(title))return {...g,items:[['Preparar','5 min muy suaves'],['Construir base',`${easy} min · esfuerzo 3/10 · puedes hablar en frases`],['Terminar','5 min suaves']],intent:'Sumar resistencia con poco coste de recuperación.',success:'Respiración cómoda y piernas con margen; camina si lo necesitas.',basis:doseWhy};
   if(/pierna|pecho|espalda/.test(title))return {...g,intent:'Mantener fuerza y masa muscular mientras mejoras corriendo.',success:'Deja 2–3 repeticiones en reserva. Sube el mínimo peso solo al completar el rango con técnica en todas las series.',basis:'La carga en kilos depende de tus últimas series registradas; no se inventa una carga nueva.'};
   if(/bici|fondo/.test(title))return {...g,intent:'Resistencia específica para el duatlón sin añadir impacto.',success:'Termina con margen para correr la próxima sesión; velocidad y desnivel no son objetivos hoy.'};
   return g;
  });
  if(copy.groups.some(g=>g.intent))copy.duration='Duración detallada en los bloques';
  return copy;
 });
 return {plans:result,phase,days:Number.isFinite(days)&&days>=0?Math.round(days):null,frequency,weeklyMinutes,median,runCount:runs.length,ready,doseWhy};
}
function compactTrainingSession(plan){
 const copy=JSON.parse(JSON.stringify(plan));
 copy.groups=(copy.groups||[]).map(g=>{
  if(/rodaje|series|tempo|interval|z2/i.test(g.title))return {title:'Carrera fácil · versión breve',items:[['Calentar','5 min suaves'],['Rodar','15 min cómodos · esfuerzo 3/10'],['Soltar','5 min suaves']]};
  if(/bici|fondo/i.test(g.title))return {title:'Bici fácil · versión breve',items:[['Duración','25 min incluyendo 5 min suaves al principio y al final'],['Esfuerzo','2–3/10']]};
  return {...g,items:(g.items||[]).slice(0,3).map(([name,dose])=>[name,String(dose).replace(/\b[3-6]\s*×/g,'2 ×')])};
 });
 copy.title='Versión breve · '+plan.title;copy.duration='Revisa el tiempo de cada bloque';copy.purpose='Mantén el hábito con menos carga. Puedes quitar un bloque si no cabe en tu agenda.';
 return copy;
}
if(typeof module!=='undefined')module.exports={trainingPrescription,compactTrainingSession};
