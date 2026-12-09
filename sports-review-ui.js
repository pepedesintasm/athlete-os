/* Imported advice never mutates the plan until an authenticated human approves. */
(() => {
  const boot = () => {
    const host = document.querySelector('#training');
    if (!host) return;
    const el = (tag, text, cls) => { const n=document.createElement(tag); if(text)n.textContent=text; if(cls)n.className=cls; return n; };
    const box=el('details',null,'sports-review-inbox card');
    box.append(el('summary','Revisión deportiva · Colabora con tu especialista'));
    box.append(el('p','Exporta el plan, comparte el contexto con tu especialista e importa su propuesta. Tú decides qué se aplica. El contexto incluye la base guardada; los ajustes diarios por fatiga pueden ser distintos.'));
    const actions=el('div',null,'sports-review-actions'), status=el('p'), list=el('div'); status.setAttribute('role','status');
    box.append(actions,status,list); host.append(box);
    let busy=false;
    async function request(action,payload) {
      if(action) { if(!window.flushAthleteStateSync) throw Error('Espera a que termine de cargar tu cuenta.'); await window.flushAthleteStateSync(); }
      const response=await fetch(action?'/api/training/review/'+action:'/api/training/reviews',action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload||{})}:{});
      const data=await response.json(); if(!response.ok)throw Error(data.error||'No se pudo completar la revisión.'); return data;
    }
    async function run(fn) { if(busy)return; busy=true; box.setAttribute('aria-busy','true'); status.textContent='Procesando…'; try { await fn(); } catch(e) {status.textContent=e.message;} finally {busy=false;box.removeAttribute('aria-busy');} }
    function button(parent,title,fn) {const b=el('button',title);b.type='button';b.onclick=()=>run(fn);parent.append(b);return b;}
    async function refresh(){ const data=await request(); list.replaceChildren(); for(const r of data.reviews)render(r); status.textContent=data.reviews.length?'':'Todavía no hay propuestas. Empieza exportando tu contexto.'; }
    button(actions,'Exportar contexto',async()=>{
      const data=await request('export');
      const bundle={...data,instructions:'Devuelve únicamente el objeto proposal_template completado como JSON. No cambies athlete_id, week ni base_snapshot_sha256. changes contiene {date,reason,plan}; copia los nueve campos completos del día en snapshot.plans. No cambies días protegidos o manuales. recommendations son textos. Usa un proposal_id nuevo. La validación no certifica seguridad ni eficacia deportiva.',proposal_template:{schema_version:'1.0',proposal_id:'',athlete_id:data.snapshot.athlete_id,week:data.snapshot.week,base_snapshot_sha256:data.base_snapshot_sha256,rationale:'',recommendations:[],changes:[]}};
      const url=URL.createObjectURL(new Blob([JSON.stringify(bundle,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='ATHLETE-OS-contexto-'+data.snapshot.week+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent='Contexto descargado. Compártelo con tu especialista junto con el protocolo de intercambio.';
    });
    const input=el('input');input.type='file';input.accept='.json,application/json';input.setAttribute('aria-label','Importar propuesta deportiva JSON');actions.append(input);
    input.onchange=()=>run(async()=>{const file=input.files[0];if(!file)return;if(file.size>200000)throw Error('El archivo debe ocupar menos de 200 KB.');const raw=await file.text();await request('stage',{proposal_json:raw});await refresh();status.textContent='Propuesta validada. Revisa los cambios antes de aprobar.';input.value='';});
    button(actions,'Actualizar revisiones',refresh);
    function render(r){
      const card=el('article',null,'sports-review-item');list.append(card);
      const labels={pending:'Pendiente de tu aprobación',applied:'Aplicada',rejected:'Rechazada',undone:'Deshecha'};
      card.append(el('h3',labels[r.status]+' · '+r.proposal.week),el('p',r.report.rationale));
      for(const warning of r.report.warnings)card.append(el('p',warning,'sports-review-warning'));
      for(const rec of r.report.recommendations)card.append(el('p','• '+rec));
      for(const c of r.proposal.changes){const detail=el('details');detail.append(el('summary',c.date+' · '+c.reason));const old=r.report.diff[r.proposal.changes.indexOf(c)];detail.append(el('pre',old));card.append(detail);}
      const row=el('div',null,'sports-review-actions');card.append(row);
      if(r.status==='pending'){
        const label=el('label'),check=el('input');check.type='checkbox';label.append(check,document.createTextNode(' He revisado las dosis y los cambios. Quiero aplicar esta propuesta.'));card.insertBefore(label,row);
        const approve=button(row,'Aprobar y aplicar',async()=>{await request('approve',{id:r.id,approval_sha256:r.report.approval_sha256});status.textContent='Propuesta aplicada. Actualizando tu plan…';location.reload();});approve.disabled=true;check.onchange=()=>approve.disabled=!check.checked;
        button(row,'Rechazar',async()=>{await request('reject',{id:r.id});await refresh();});
      }
      if(r.status==='applied')button(row,'Deshacer esta propuesta',async()=>{await request('undo',{id:r.id});location.reload();});
    }
    box.addEventListener('toggle',()=>{if(box.open)run(refresh);});
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
