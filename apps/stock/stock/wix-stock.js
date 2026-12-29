/* ADN66 V3 — Wix maître, aucune association manuelle. */
(()=>{'use strict';
 const SOURCE_KEY='adn66_wix_stock_source_v1',PENDING_KEY='adn66_stock_publish_v3',names={vehicle:'Véhicule',local:'Local',both:'Véhicule + local'};
 const card=document.createElement('section');card.className='card wix-card';
 card.innerHTML='<div class="cardBd"><div class="toolbar"><label for="wixSource">Stock envoyé à Wix</label><select class="search" id="wixSource"><option value="vehicle">Véhicule</option><option value="local">Local</option><option value="both">Véhicule + local</option></select></div><p id="wixStatus" role="status">Chargement du stock Wix…</p><p id="wixChoiceStatus">Choix mémorisé sur cet appareil.</p><button class="btn" id="wixRecover" type="button" hidden>Reprendre depuis le stock Wix</button></div>';
 document.querySelector('main').prepend(card);
 const source=document.getElementById('wixSource'),status=document.getElementById('wixStatus'),recoverButton=document.getElementById('wixRecover');
 try{const saved=localStorage.getItem(SOURCE_KEY);source.value=Object.hasOwn(names,saved)?saved:'both';localStorage.setItem(SOURCE_KEY,source.value);}catch{}
 source.addEventListener('change',()=>{try{localStorage.setItem(SOURCE_KEY,source.value);document.getElementById('wixChoiceStatus').textContent='Choix enregistré : '+names[source.value]+'.';}catch{document.getElementById('wixChoiceStatus').textContent='Stockage local indisponible.';}});
 const review=document.createElement('dialog');review.id='wixReviewDialog';review.className='wix-dialog';
 review.innerHTML='<h2>Publier les quantités modifiées</h2><p id="wixReviewSummary"></p><div class="wix-table-wrap"><table><thead><tr><th>Article de l’outil → Wix</th><th>Actuel Wix</th><th>À envoyer</th></tr></thead><tbody id="wixReviewRows"></tbody></table></div><div class="modalActions"><button class="btn" id="wixCancel" type="button">Annuler</button><button class="btn primary" id="wixConfirm" type="button">Publier ces modifications</button></div>';
 document.body.append(review);
 let latest=window.lastWixView||null,refreshing=null,stickyResult=false;
 window.wixBadge=id=>{const row=latest?.wix?.find(r=>r.id===id);return '<p class="wixQty'+(latest?.stale?' stale':'')+'" data-wix-id="'+esc(id)+'">Wix : '+(row?.quantity===null||row?.quantity===undefined?'—':esc(row.quantity))+(row?.issue?' · '+esc(row.issue):'')+'</p>';};
 function freshness(data){if(!data.checkedAt)return 'Stock Wix non chargé.';return (data.stale?'Dernière lecture conservée : ':'Synchronisé avec Wix à ')+new Date(data.checkedAt).toLocaleTimeString('fr-FR')+(data.stale?' — '+(data.message||'actualisation indisponible'):'.');}
 window.applyWixView=data=>{latest=data;if(!stickyResult||data.stale)status.textContent=freshness(data);};
 window.wixLoadError=error=>{if(latest)latest={...latest,stale:true,message:error.message};status.textContent='Actualisation Wix impossible : '+error.message;};
 if(latest)window.applyWixView(latest);renderAll();
 async function api(action,body={}){
  const pin=getPublishKey();if(!pin)throw new Error('Renseigne ton mot de passe de publication.');
  const r=await fetch(STOCK_WORKER_URL+'/api/stock/'+action,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({...body,pin})});
  const data=await r.json().catch(()=>({}));if(!r.ok||data.ok!==true){const error=new Error(data.message||'Réponse du serveur illisible.');error.data=data;throw error;}return data;
 }
 function acknowledge(delta,ids){for(const scope of ['vehicle','local'])for(const item of delta[scope]||[]){if(ids&&!ids.has(item.id))continue;state.baseline[scope][item.id]=item.qty;if(qty(scope,item.id)===item.qty)(scope==='vehicle'?state.dirtyVehicle:state.dirtyLocal).delete(item.id);}persistLocal();}
 function applyData(data){if(!data)return;window.applyWixView(data);mergeRemote('vehicle',data.vehicle);mergeRemote('local',data.local);persistLocal();renderAll();}
 function showResult(result){stickyResult=true;status.textContent=result.message||'Publication traitée.';if(result.warning)status.append(document.createTextNode(' '+result.warning));for(const row of result.results||[]){if(!row.productUrl)continue;let url;try{url=new URL(row.productUrl);}catch{continue;}if(url.protocol!=='https:')continue;const a=document.createElement('a');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Voir '+row.name+' sur '+url.hostname;status.append(document.createElement('br'),a);}}
 function pending(){try{return JSON.parse(localStorage.getItem(PENDING_KEY)||'null');}catch{return null;}}
 async function resolvePending(){
  const p=pending();if(!p)return;
  try{const d=await api('wix/result',{protocol:3,previewId:p.body.previewId});
   if(d.state==='preview'){localStorage.removeItem(PENDING_KEY);recoverButton.hidden=true;return;}
   if(d.result){const r=d.result;acknowledge(p.delta,new Set(r.handledIds||[]));applyData(r.data);showResult(r);}
   if(['applied','partial'].includes(d.state)){localStorage.removeItem(PENDING_KEY);recoverButton.hidden=true;}
   else{status.append(document.createTextNode(' Envoi interrompu ou incertain : aucun renvoi automatique.'));recoverButton.hidden=d.state==='applying';}
  }catch(error){status.textContent='Vérification de la dernière publication : '+error.message;}
 }
 async function refreshNow(){if(refreshing)return refreshing;if(publicationInProgress||review.open)return null;refreshing=(async()=>{if(!pending())stickyResult=false;const d=await reloadAll(true);if(!d)return null;if(pending())await resolvePending();return d;})();try{return await refreshing;}finally{refreshing=null;}}
 recoverButton.addEventListener('click',async()=>{const p=pending();if(!p)return;if(!confirm('Recharger les quantités réellement présentes dans Wix et abandonner les ajustements de cet envoi incertain ? Les autres modifications restent conservées.'))return;
  const data=await workerLoad();if(data.stale){status.textContent='Lecture Wix indisponible. Réessayer plus tard.';return;}
  for(const scope of ['vehicle','local'])for(const e of p.delta[scope]||[]){const row=data[scope].items.find(i=>i.id===e.id);state[scope][e.id]=row.qty;state.baseline[scope][e.id]=row.qty;(scope==='vehicle'?state.dirtyVehicle:state.dirtyLocal).delete(e.id);}
  localStorage.removeItem(PENDING_KEY);recoverButton.hidden=true;stickyResult=false;applyData(data);status.textContent='Stock Wix rechargé. Aucun nouvel envoi effectué.';
 });
 function confirmPlan(data){document.getElementById('wixReviewSummary').textContent=names[data.source]+' : '+data.plan.length+' article(s) concerné(s) sur Wix.'+(data.physicalOnly?.length?' '+data.physicalOnly.length+' article(s) enregistré(s) uniquement dans le stock physique.':'');
  document.getElementById('wixReviewRows').innerHTML=data.plan.map(p=>'<tr><td>'+esc(p.localName)+' → '+esc(p.name)+'</td><td>'+(p.before===null?'Sans compteur':esc(p.before))+'</td><td><strong>'+esc(p.after)+'</strong></td></tr>').join('');
  return new Promise(resolve=>{let accepted=false;const yes=()=>{accepted=true;review.close();},no=()=>review.close(),closed=()=>{document.getElementById('wixConfirm').removeEventListener('click',yes);document.getElementById('wixCancel').removeEventListener('click',no);review.removeEventListener('close',closed);resolve(accepted);};document.getElementById('wixConfirm').addEventListener('click',yes);document.getElementById('wixCancel').addEventListener('click',no);review.addEventListener('close',closed);review.showModal();});
 }
 workerPublish=async function(scope){
  await stockReady;if(pending()){await resolvePending();if(pending())throw new Error('La dernière publication doit être vérifiée avant un nouvel envoi.');}
  const loaded=await reloadAll(true);if(!loaded||loaded.stale)throw new Error('Lecture Wix récente indisponible. Les modifications restent conservées.');
  const delta={vehicle:[],local:[]};for(const part of ['vehicle','local'])if(scope===part||scope==='all')for(const id of part==='vehicle'?state.dirtyVehicle:state.dirtyLocal){const before=state.baseline[part][id],value=qty(part,id);if(!Number.isSafeInteger(before))throw new Error('Recharger le stock Wix.');if(value!==before)delta[part].push({id,before,qty:value});}
  if(!delta.vehicle.length&&!delta.local.length){status.textContent='Aucune quantité modifiée à publier.';toast(status.textContent);return null;}
  const body={protocol:3,scope,wixSource:source.value,changes:delta};
  try{
   const plan=await api('wix/preview',body);hidePublishLoading();if(!await confirmPlan(plan)){status.textContent='Publication annulée. Modifications conservées.';return null;}
   const request={...body,previewId:plan.previewId};localStorage.setItem(PENDING_KEY,JSON.stringify({body:request,delta}));showPublishLoading('Publication','Envoi puis relecture du stock dans Wix…');
   const result=await api('publish',request);acknowledge(delta,new Set(result.handledIds));applyData(result.data);localStorage.removeItem(PENDING_KEY);showResult(result);return {ok:true,wix:result};
  }catch(error){
   if(error.data?.handledIds){acknowledge(delta,new Set(error.data.handledIds));applyData(error.data.data);showResult(error.data);await resolvePending();}
   else{if(error.data?.data)applyData(error.data.data);status.textContent=error.message;}
   throw error;
  }
 };
 const setKey=setPublishKey;setPublishKey=function(value){setKey(value);refreshNow().catch(error=>window.wixLoadError(error));};
 stockReady.finally(()=>{if(!getPublishKey())status.textContent='Renseigne ton mot de passe de publication pour actualiser Wix.';else resolvePending().catch(error=>window.wixLoadError(error));});
 setInterval(()=>{if(document.visibilityState==='visible')refreshNow().catch(error=>window.wixLoadError(error));},15000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshNow().catch(error=>window.wixLoadError(error));});
 window.addEventListener('online',()=>refreshNow().catch(error=>window.wixLoadError(error)));
})();
