/* ADN66 — choix du stock Wix et associations, 29/12/2026. */
(() => {
  'use strict';
  const storageKey='adn66_wix_stock_source_v1';
  const sourceNames={vehicle:'Véhicule',local:'Local',both:'Véhicule + local'};
  const card=document.createElement('section');
  card.className='card wix-card';
  card.innerHTML='<div class="cardBd"><div class="toolbar"><label for="wixSource">Stock envoyé à Wix</label><select class="search" id="wixSource"><option value="off">Ne pas envoyer à Wix</option value="vehicle">Véhicule uniquement</option><option value="local">Local uniquement</option><option value="both">Véhicule + local</option></select><button class="btn" id="wixSettings" type="button">Associer les produits</button></div><p id="wixStatus" role="status">Choisis le stock à envoyer, puis utilise un bouton Publier. Les articles non associés restent inchangés sur Wix.</p></div>';
  document.querySelector('main').prepend(card);
  const source=document.getElementById('wixSource'),status=document.getElementById('wixStatus');
  try{const saved=localStorage.getItem(storageKey);if(['off','vehicle','local','both'].includes(saved))source.value=saved;}catch{}
  source.addEventListener('change',()=>{try{localStorage.setItem(storageKey,source.value);}catch{}status.textContent=source.value==='off'?'La publication enregistre les stocks de l’outil.':'À la publication : Wix recevra le stock « '+sourceNames[source.value]+' ». Pour envoyer tes modifications des deux stocks, utilise Publier tout.';});
  const settings=document.createElement('dialog');
  settings.id='wixSettingsDialog';settings.className='wix-dialog';
  settings.innerHTML='<form method="dialog" class="wix-dialog-head"><h2>Associer les produits Wix</h2><button class="btn" aria-label="Fermer les associations">Fermer</button></form><p>Choisis la référence Wix correspondant à chaque article. Vérifie le format et la variante. Laisse vide pour ne pas envoyer cet article.</p><div id="wixMappings"></div><p id="wixConfigStatus" role="status"></p><button class="btn primary" id="wixSaveMappings" type="button">Enregistrer les associations</button>';
  document.body.append(settings);
  const review=document.createElement('dialog');review.id='wixReviewDialog';review.className='wix-dialog';
  review.innerHTML='<h2>Vérifier la publication Wix</h2><p id="wixReviewSummary"></p><p>Les quantités affichées remplaceront celles de Wix. Les commandes Wix ne modifient pas automatiquement les stocks de cet outil.</p><div class="wix-table-wrap"><table><thead><tr><th>Article Wix</th><th>Actuel Wix</th><th>À envoyer</th></tr></thead><tbody id="wixReviewRows"></tbody></table></div><div class="modalActions"><button class="btn" id="wixCancel" type="button">Annuler</button><button class="btn primary" id="wixConfirm" type="button">Publier ces quantités</button></div>';
  document.body.append(review);
  let available=[],savedMappings=[];
  async function api(action,body={}){
    const pin=getPublishKey();
    if(!pin){openPublishSheet();throw new Error('Enregistre le mot de passe de publication.');}
    const response=await fetch(STOCK_WORKER_URL+'/api/stock/'+action,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({...body,pin})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.ok!==true){
      const saved=data.published?.length?' Stocks enregistrés dans l’outil ; envoi Wix non terminé.':'';
      throw new Error((data.message||data.error||'Réponse du serveur illisible.')+saved);
    }
    return data;
  }
  document.getElementById('wixSettings').addEventListener('click',async()=>{
    if(!getPublishKey()){openPublishSheet();toast('Enregistre le mot de passe de publication.');return;}
    settings.showModal();document.getElementById('wixMappings').textContent='Chargement des produits Wix…';
    document.getElementById('wixSaveMappings').disabled=true;
    document.getElementById('wixConfigStatus').textContent='';
    try{
      const data=await api('wix/catalogue');available=data.items;savedMappings=data.mappings;
      if(!Array.isArray(available)||!Array.isArray(savedMappings))throw new Error('Catalogue Wix invalide.');
      const byLocal=new Map(savedMappings.map(m=>[m.localId,m.inventoryId]));
      document.getElementById('wixMappings').innerHTML=products.map(p=>{
        const current=byLocal.get(p.id)||'';
        const missing=current&&!available.some(item=>item.inventoryId===current);
        const options=available.map(item=>'<option value="'+esc(item.inventoryId)+'"'+(item.preorder?' disabled':'')+'>'+esc(item.name+(item.variant?' — '+item.variant:'')+(item.preorder?' (précommande à désactiver)':''))+'</option>').join('');
        return '<label class="wix-map-row"><span>'+esc(p.name)+'</span><select data-wix-local="'+esc(p.id)+'"><option value="">Ne pas envoyer cet article</option>'+(missing?'<option value="'+esc(current)+'">Association indisponible — à corriger</option>':'')+options+'</select></label>';
      }).join('');
      for(const select of settings.querySelectorAll('[data-wix-local]'))select.value=byLocal.get(select.dataset.wixLocal)||'';
      document.getElementById('wixSaveMappings').disabled=false;
    }catch(error){document.getElementById('wixMappings').textContent=error.message;}
  });
  document.getElementById('wixSaveMappings').addEventListener('click',async()=>{
    const button=document.getElementById('wixSaveMappings');button.disabled=true;
    const info=document.getElementById('wixConfigStatus');
    try{
      const mappings=[...settings.querySelectorAll('[data-wix-local]')].filter(s=>s.value).map(s=>({localId:s.dataset.wixLocal,inventoryId:s.value}));
      if(new Set(mappings.map(m=>m.inventoryId)).size!==mappings.length)throw new Error('Un même article Wix est sélectionné plusieurs fois.');
      const result=await api('wix/config',{mappings});savedMappings=result.mappings;
      info.textContent=mappings.length+' association(s) enregistrée(s).';status.textContent=info.textContent;
    }catch(error){info.textContent=error.message;}finally{button.disabled=false;}
  });
  function confirmPlan(data){
    const changes=data.plan.filter(p=>p.change).length;
    document.getElementById('wixReviewSummary').textContent=sourceNames[data.source]+' : '+changes+' changement(s), '+data.ignored+' article(s) non associé(s).';
    document.getElementById('wixReviewRows').innerHTML=data.plan.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+(p.before===null?'Disponible sans compteur':esc(p.before))+'</td><td><strong>'+esc(p.after)+'</strong></td></tr>').join('');
    return new Promise(resolve=>{
      let accepted=false;
      const yes=()=>{accepted=true;review.close();};const no=()=>review.close();
      const closed=()=>{document.getElementById('wixConfirm').removeEventListener('click',yes);document.getElementById('wixCancel').removeEventListener('click',no);review.removeEventListener('close',closed);resolve(accepted);};
      document.getElementById('wixConfirm').addEventListener('click',yes);document.getElementById('wixCancel').addEventListener('click',no);review.addEventListener('close',closed);review.showModal();
    });
  }
  const legacyPublish=workerPublish;
  workerPublish=async function(scope){
    if(source.value==='off')return legacyPublish(scope);
    if(!getPublishKey()){openPublishSheet();toast('Mot de passe obligatoire.');return null;}
    const content={};
    if(scope==='vehicle'||scope==='all')content.vehicle=snapshot('vehicle');
    if(scope==='local'||scope==='all')content.local=snapshot('local');
    const body={scope,content,wixSource:source.value};
    try{
      const plan=await api('wix/preview',body);
      hidePublishLoading();
      if(!await confirmPlan(plan)){status.textContent='Publication annulée. Aucune quantité envoyée.';return null;}
      showPublishLoading('Publication des stocks','Enregistrement des stocks, envoi à Wix et actualisation de la boutique…');
      const result=await api('publish',{...body,previewId:plan.previewId});
      status.textContent=result.wix.warning||('Wix mis à jour : '+result.wix.changed+' changement(s). Boutique aperos.net actualisée.');
      return result;
    }catch(error){status.textContent=error.message;throw error;}
  };
})();
