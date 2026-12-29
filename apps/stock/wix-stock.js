/* ADN66 V2.1 — reconnaissance automatique et confirmation par relecture Wix. */
(() => {
  'use strict';
  const key='adn66_wix_stock_source_v1',names={vehicle:'Véhicule',local:'Local',both:'Véhicule + local'};
  const card=document.createElement('section');card.className='card wix-card';
  card.innerHTML='<div class="cardBd"><div class="toolbar"><label for="wixSource">Stock envoyé à Wix</label><select class="search" id="wixSource"><option value="vehicle">Véhicule</option><option value="local">Local</option><option value="both">Véhicule + local</option></select><button class="btn" id="wixSettings" type="button">Produits Wix</button></div><p id="wixStatus" role="status">Reconnaissance des produits Wix au démarrage…</p><p id="wixChoiceStatus">Choix mémorisé sur cet appareil.</p></div>';
  document.querySelector('main').prepend(card);
  const source=document.getElementById('wixSource'),status=document.getElementById('wixStatus');
  try{const saved=localStorage.getItem(key);source.value=Object.hasOwn(names,saved)?saved:'vehicle';localStorage.setItem(key,source.value);}catch{}
  source.addEventListener('change',()=>{try{localStorage.setItem(key,source.value);document.getElementById('wixChoiceStatus').textContent='Choix enregistré : '+names[source.value]+'.';}catch{document.getElementById('wixChoiceStatus').textContent='Ce navigateur ne permet pas de mémoriser le choix.';}});
  const settings=document.createElement('dialog');settings.id='wixSettingsDialog';settings.className='wix-dialog';
  settings.innerHTML='<form method="dialog" class="wix-dialog-head"><h2>Vérifier les produits Wix</h2><button class="btn" aria-label="Fermer les associations">Fermer</button></form><p>Les références certaines sont reconnues automatiquement. Vérifie ici les produits restants, leur contenance et leur variante.</p><div id="wixMappings"></div><p id="wixConfigStatus" role="status"></p><button class="btn primary" id="wixSaveMappings" type="button">Enregistrer</button>';
  document.body.append(settings);
  const review=document.createElement('dialog');review.id='wixReviewDialog';review.className='wix-dialog';
  review.innerHTML='<h2>Publier les quantités modifiées</h2><p id="wixReviewSummary"></p><div class="wix-table-wrap"><table><thead><tr><th>Article modifié</th><th>Actuel Wix</th><th>À envoyer</th></tr></thead><tbody id="wixReviewRows"></tbody></table></div><div class="modalActions"><button class="btn" id="wixCancel" type="button">Annuler</button><button class="btn primary" id="wixConfirm" type="button">Publier ces modifications</button></div>';
  document.body.append(review);
  let latest=null,autoPending=null;
  async function api(action,body={}){
    const pin=getPublishKey();if(!pin)throw new Error('Renseigne ton mot de passe de publication en haut à droite.');
    const response=await fetch(STOCK_WORKER_URL+'/api/stock/'+action,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({...body,pin})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.ok!==true){const error=new Error((data.message||data.error||'Réponse du serveur illisible.')+(data.published?.length?' Stocks enregistrés dans l’outil ; envoi Wix non terminé.':''));error.data=data;throw error;}
    return data;
  }
  async function automatic(){
    if(autoPending)return autoPending;
    if(!getPublishKey()){status.textContent='Renseigne ton mot de passe de publication en haut à droite pour charger Wix.';return null;}
    autoPending=(async()=>{
      status.textContent='Reconnaissance des produits Wix…';
      const descriptors=products.map(p=>({id:p.id,name:p.name}));
      let data;
      for(let attempt=0;attempt<2;attempt++){
        try{data=await api('wix/auto',{products:descriptors});break;}
        catch(error){if(attempt||!/en cours/.test(error.message))throw error;await new Promise(resolve=>setTimeout(resolve,2000));}
      }
      if(!Array.isArray(data?.items)||!Array.isArray(data.mappings)||!Array.isArray(data.unresolved))throw new Error('Liste Wix invalide.');
      latest=data;status.textContent=data.recognized+' produit(s) reconnu(s)'+(data.unresolved.length?' ; '+data.unresolved.length+' référence(s) à vérifier si tu les modifies.':'.');
      document.getElementById('wixSettings').textContent=data.unresolved.length?'Vérifier '+data.unresolved.length+' produits':'Produits Wix';
      return data;
    })();
    try{return await autoPending;}finally{autoPending=null;}
  }
  document.getElementById('wixSettings').addEventListener('click',async()=>{
    if(!getPublishKey()){openPublishSheet();return;}
    settings.showModal();document.getElementById('wixMappings').textContent='Chargement…';document.getElementById('wixSaveMappings').disabled=true;
    try{
      const data=await automatic(),byLocal=new Map(data.mappings.map(m=>[m.localId,m.inventoryId]));
      const missing=new Set(data.unresolved.map(p=>p.id));
      const ordered=[...products].sort((a,b)=>Number(missing.has(b.id))-Number(missing.has(a.id)));
      document.getElementById('wixMappings').innerHTML=ordered.map(p=>'<label class="wix-map-row"><span>'+esc(p.name)+'</span><select data-wix-local="'+esc(p.id)+'"><option value="">Référence Wix à vérifier</option>'+data.items.map(item=>'<option value="'+esc(item.inventoryId)+'"'+(item.preorder?' disabled':'')+'>'+esc(item.name+(item.variant?' — '+item.variant:'')+(item.preorder?' (précommande)':''))+'</option>').join('')+'</select></label>').join('');
      for(const select of settings.querySelectorAll('[data-wix-local]'))select.value=byLocal.get(select.dataset.wixLocal)||'';
      document.getElementById('wixSaveMappings').disabled=false;
    }catch(error){document.getElementById('wixMappings').textContent=error.message;}
  });
  document.getElementById('wixSaveMappings').addEventListener('click',async()=>{
    const button=document.getElementById('wixSaveMappings'),info=document.getElementById('wixConfigStatus');button.disabled=true;
    try{
      const mappings=[...settings.querySelectorAll('[data-wix-local]')].filter(s=>s.value).map(s=>({localId:s.dataset.wixLocal,inventoryId:s.value}));
      if(new Set(mappings.map(m=>m.inventoryId)).size!==mappings.length)throw new Error('Un même produit Wix est sélectionné plusieurs fois.');
      await api('wix/config',{mappings});await automatic();info.textContent='Correspondances enregistrées.';
    }catch(error){info.textContent=error.message;}finally{button.disabled=false;}
  });
  function confirmPlan(data){
    document.getElementById('wixReviewSummary').textContent=names[data.source]+' : '+data.plan.length+' article(s) modifié(s) concerné(s) sur Wix.';
    document.getElementById('wixReviewRows').innerHTML=data.plan.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+(p.before===null?'Sans compteur':esc(p.before))+'</td><td><strong>'+esc(p.after)+'</strong></td></tr>').join('');
    return new Promise(resolve=>{
      let accepted=false;const yes=()=>{accepted=true;review.close();},no=()=>review.close();
      const closed=()=>{document.getElementById('wixConfirm').removeEventListener('click',yes);document.getElementById('wixCancel').removeEventListener('click',no);review.removeEventListener('close',closed);resolve(accepted);};
      document.getElementById('wixConfirm').addEventListener('click',yes);document.getElementById('wixCancel').addEventListener('click',no);review.addEventListener('close',closed);review.showModal();
    });
  }
  function acknowledge(delta,onlyIds){
    for(const scope of ['vehicle','local'])for(const item of delta[scope]){
      if(onlyIds&&!onlyIds.has(item.id))continue;
      state.baseline[scope][item.id]=item.qty;
      if(qty(scope,item.id)===item.qty)(scope==='vehicle'?state.dirtyVehicle:state.dirtyLocal).delete(item.id);
    }
    persistLocal();renderAll();
  }
  function showResult(wix,message){
    status.textContent=message||wix?.message||'Stocks enregistrés.';
    if(wix?.warning)status.append(document.createTextNode(' '+wix.warning));
    const urls=new Set();
    for(const row of wix?.results||[]){
      if(!row.productUrl||urls.has(row.productUrl))continue;
      let url;try{url=new URL(row.productUrl);}catch{continue;}if(url.protocol!=='https:')continue;urls.add(row.productUrl);
      const link=document.createElement('a');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
      link.textContent='Voir '+row.name+' sur '+url.hostname;status.append(document.createElement('br'),link);
    }
  }
  workerPublish=async function(scope){
    await stockReady;
    const delta={vehicle:[],local:[]};
    for(const part of ['vehicle','local'])if(scope===part||scope==='all')for(const id of part==='vehicle'?state.dirtyVehicle:state.dirtyLocal){
      const before=state.baseline[part][id],value=qty(part,id);
      if(!Number.isSafeInteger(before))throw new Error('Recharger les stocks avant publication.');
      if(value!==before)delta[part].push({id,before,qty:value});
    }
    if(!delta.vehicle.length&&!delta.local.length){status.textContent='Aucune quantité modifiée à publier.';toast(status.textContent);return null;}
    if(!getPublishKey()){openPublishSheet();toast('Mot de passe obligatoire.');return null;}
    const body={protocol:2,scope,wixSource:source.value,changes:delta};
    try{
      if(!latest)await automatic();
      const plan=await api('wix/preview',body);hidePublishLoading();
      if(!await confirmPlan(plan)){status.textContent='Publication annulée. Modifications conservées.';return null;}
      showPublishLoading('Publication','Envoi puis relecture du stock dans Wix…');
      const result=await api('publish',{...body,previewId:plan.previewId});acknowledge(delta);
      showResult(result.wix,result.wix?.message||'Stocks enregistrés ; aucun article modifié dans le stock sélectionné pour Wix.');return result;
    }catch(error){
      if(error.data?.wix?.results)acknowledge(delta,new Set(error.data.wix.results.filter(r=>r.ok).map(r=>r.localId)));
      showResult(error.data?.wix,error.message);throw error;
    }
  };
  const originalSetKey=setPublishKey;
  setPublishKey=function(value){originalSetKey(value);automatic().catch(error=>{status.textContent=error.message;});};
  automatic().catch(error=>{status.textContent=error.message;});
})();
