import {initCatalogueAdmin} from './catalogue-admin.mjs';
import {loadPublishedCatalogue,catalogueProductTitle,httpsImage} from './catalogue-search.mjs';
export function initGlobalCatalogue({client,state,rpc,refresh,showPage,assertOnline,status,esc}) {
  const $=s=>document.querySelector(s);
  const message=(s,bad=false)=>{const e=$('#globalCatalogueMessage');if(e){e.textContent=s;e.classList.toggle('error',bad);}};
  let selected=null,selectedTenant=null,stream=null,timer=null,busy=false,listPage=0,listRequest=0,lookupRequest=0;
  const price=value=>value===null||value===undefined?'Non renseigné':new Intl.NumberFormat('fr-FR').format(value)+' F CFA';
  const volume=p=>p.volume_ml? (p.volume_ml%1000===0?p.volume_ml/1000+' L':p.volume_ml%10===0?p.volume_ml/10+' cl':p.volume_ml+' ml'):'contenance non précisée';
  function proposal(v={}) {
    const f=$('#globalCatalogueProposal');f.hidden=false;
    for(const [k,val] of Object.entries({nom:v.nom||'',marque:v.marque||'',categorie:v.categorie||'autres',volume:v.volume||'',conditionnement:v.conditionnement||'',photo:v.photo||''})) f.elements[k].value=val;
    selected=null;selectedTenant=null;$('#globalCatalogueAdd').hidden=true;
  }
  function render(p) {
    selected=p;selectedTenant=state.tenant;const form=$('#globalCatalogueAdd');form.elements.achat.value=p.prix_achat_reference??'';form.elements.vente.value=p.prix_vente_reference??'';$('#globalCatalogueMatches').innerHTML='<article class="card"><strong>'+esc(catalogueProductTitle(p))+'</strong><p>'+esc(p.marque||'Marque non renseignée')+' · '+esc(volume(p))+'</p><p>Prix de référence — achat : '+esc(price(p.prix_achat_reference))+' ; vente : '+esc(price(p.prix_vente_reference))+'</p>'+(httpsImage(p.photo_url)?'<img src="'+esc(p.photo_url)+'" alt="" style="max-width:110px">':'')+'</article>';
    $('#globalCatalogueProposal').hidden=true;
    $('#globalCatalogueAdd').hidden=!['proprietaire','gerant'].includes(state.role);
  }
  async function lookup(raw) {
    assertOnline();if(!state.tenant||!state.user)throw Error('Connecte-toi et sélectionne ton maquis.');
    const request=++lookupRequest,tenant=state.tenant,user=state.user.id;selected=null;selectedTenant=null;
    const code=String(raw||'').trim();if(!/^[0-9]{8,14}$/.test(code))throw Error('Code-barres invalide : 8 à 14 chiffres.');
    $('#globalCatalogueMatches').replaceChildren();$('#globalCatalogueProposal').hidden=true;$('#globalCatalogueAdd').hidden=true;
    message('Recherche dans le catalogue partagé…');
    const {data,error}=await client.from('mp_catalogue_produits').select('id,code_barres,nom,marque,categorie,volume_ml,conditionnement,photo_url,fournisseur,source_url,verification,prix_achat_reference,prix_vente_reference').eq('code_barres',code).eq('statut','publie').maybeSingle();
    if(request!==lookupRequest||tenant!==state.tenant||user!==state.user?.id)return;
    if(error)throw error;if(data){render(data);message('Produit publié trouvé. Tu peux l’ajouter à ton stock avec tes propres prix.');return;}
    let v={nom:'',marque:'',categorie:'autres',volume:'',conditionnement:'',photo:''},source='saisie_manuelle';
    try {const r=await fetch('https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json');if(r.ok){const j=await r.json(),p=j.product;if(j.status===1&&p){source='open_food_facts';const tags=(p.categories_tags||[]).join(' ').toLowerCase();let cat=tags.includes('waters')?'eau':tags.includes('beers')?'biere':tags.includes('juices')||tags.includes('sodas')?'sodas_jus':tags.includes('energy-drinks')?'boissons_energisantes':'autres';let q='';const m=String(p.product_quantity||'').match(/([0-9]+(?:[.,][0-9]+)?)\s*(ml|cl|l)?/i);if(m){const n=Number(m[1].replace(',','.'))*(m[2]==='l'?1000:m[2]==='cl'?10:1);if(Number.isFinite(n)&&n>0&&n<=100000)q=String(Math.round(n));}v={nom:p.product_name_fr||p.product_name||'',marque:p.brands||'',categorie:cat,volume:q,conditionnement:p.packaging||'',photo:p.image_front_url||''};}}}catch{}
    if(request!==lookupRequest||tenant!==state.tenant||user!==state.user?.id)return;
    $('#globalCatalogueProposal').dataset.source=source;proposal(v);message(v.nom?'Fiche publique trouvée : vérifie et complète avant de proposer.':'Produit absent : complète la fiche manuellement.');
  }
  async function stopCamera(){if(timer){clearInterval(timer);timer=null;}if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}const v=$('#globalCatalogueVideo');if(v){v.srcObject=null;v.hidden=true;}$('#globalCatalogueStop').hidden=true;}
  async function startCamera(){assertOnline();if(!('BarcodeDetector'in window)||!navigator.mediaDevices?.getUserMedia)throw Error('Caméra indisponible : saisis le code-barres.');await stopCamera();const d=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e']});stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});const v=$('#globalCatalogueVideo');v.srcObject=stream;v.hidden=false;$('#globalCatalogueStop').hidden=false;await v.play();timer=setInterval(async()=>{if(busy||!stream||v.readyState<2)return;busy=true;try{const a=await d.detect(v);if(a[0]?.rawValue){$('#globalCatalogueBarcode').value=a[0].rawValue;await stopCamera();await lookup(a[0].rawValue);}}catch(e){message(e.message,true);}finally{busy=false;}},650);}
  async function submitProposal(e){e.preventDefault();assertOnline();const f=e.currentTarget,code=$('#globalCatalogueBarcode').value.trim()||null,vol=f.elements.volume.value===''?0:Number(f.elements.volume.value),photo=f.elements.photo.value.trim();if(code&&!/^[0-9]{8,14}$/.test(code))throw Error('Code-barres invalide.');if(!Number.isInteger(vol)||vol<0||vol>100000)throw Error('Contenance invalide.');if(photo&&!/^https:\/\//i.test(photo))throw Error('La photo doit être en HTTPS.');const {error}=await client.from('mp_catalogue_produits').insert({code_barres:code,nom:f.elements.nom.value.trim(),marque:f.elements.marque.value.trim(),categorie:f.elements.categorie.value,volume_ml:vol,conditionnement:f.elements.conditionnement.value.trim(),photo_url:photo||null,source_donnees:$('#globalCatalogueProposal').dataset.source||'saisie_manuelle',statut:'en_attente',cree_par:state.user.id,maquis_id:state.tenant});if(error)throw error;f.reset();f.hidden=true;message('Proposition envoyée à IGC pour validation. Aucun stock ni aucune vente créés.');}
  async function addProduct(e){e.preventDefault();if(!selected||selectedTenant!==state.tenant)throw Error('Sélectionnez une boisson pour ce maquis.');if(!['proprietaire','gerant'].includes(state.role))throw Error('Action réservée au responsable.');const f=e.currentTarget;await rpc('mp_ajouter_boisson_catalogue',{p_maquis:state.tenant,p_catalogue_produit:selected.id,p_achat:Number(f.elements.achat.value),p_vente:Number(f.elements.vente.value)});f.reset();message('Produit ajouté au stock local avec stock initial à zéro. Aucune vente créée.');selected=null;selectedTenant=null;$('#globalCatalogueAdd').hidden=true;await refresh();showPage('stock');}
  async function pending(){if(!state.admin)return;const box=$('#globalCataloguePending');box.textContent='Chargement…';const {data,error}=await client.from('mp_catalogue_produits').select('id,nom,marque,code_barres,volume_ml,categorie,conditionnement,fournisseur,verification,prix_achat_reference,prix_vente_reference').eq('statut','en_attente').order('cree_le').limit(100);if(error){box.textContent=error.message;return;}box.innerHTML=data.length?data.map(p=>'<article class="card"><b>'+esc(p.nom)+'</b><p>'+esc(p.marque||'')+' · '+esc(volume(p))+' · '+esc(p.code_barres||'Sans EAN')+' · '+esc(p.conditionnement||'Emballage à compléter')+'</p><p>'+esc(p.verification||'')+'</p><button class="gold3d" data-global-edit="'+p.id+'" type="button">Modifier la fiche et les prix</button> <button class="green3d" data-global-review="publie" data-id="'+p.id+'">Publier</button> <button class="secondary3d" data-global-review="rejete" data-id="'+p.id+'">Rejeter</button></article>').join(''):'Aucune proposition en attente.';}
  async function browse(page=0){
    const request=++listRequest,tenant=state.tenant,user=state.user?.id;
    const list=$('#globalCatalogueList'),info=$('#globalCatalogueListStatus');
    list.replaceChildren();$('#globalCataloguePrevious').disabled=true;$('#globalCatalogueNext').disabled=true;
    if(!user){info.textContent='Connecte-toi pour consulter les boissons.';return;}
    info.textContent='Chargement des boissons publiées…';
    try{
      assertOnline();
      const result=await loadPublishedCatalogue(client,{query:$('#globalCatalogueSearch').value,supplier:$('#globalCatalogueSupplier').value,page});
      if(request!==listRequest||tenant!==state.tenant||user!==state.user?.id)return;
      listPage=result.page;
      info.textContent=result.total?result.total+' boisson(s) publiée(s) — page '+(page+1):'Aucune boisson publiée pour cette recherche. Vous pouvez proposer une référence manquante par code-barres.';
      for(const p of result.items){
        const card=document.createElement('article');card.className='card';
        const title=document.createElement('strong');title.textContent=catalogueProductTitle(p);card.append(title);
        const detail=document.createElement('p');detail.textContent=[p.fournisseur,p.categorie].filter(Boolean).join(' · ');card.append(detail);
        if(httpsImage(p.photo_url)){const img=document.createElement('img');img.src=p.photo_url;img.alt=catalogueProductTitle(p);img.width=60;img.height=90;img.loading='lazy';img.style.objectFit='contain';img.addEventListener('error',()=>img.remove(),{once:true});card.append(img);}
        const button=document.createElement('button');button.type='button';button.className='green3d';button.textContent='Voir cette boisson';
        button.onclick=()=>{if(tenant!==state.tenant||user!==state.user?.id)return;lookupRequest++;$('#globalCatalogueBarcode').value=p.code_barres||'';render(p);$('#globalCatalogueMatches').scrollIntoView({behavior:'smooth',block:'start'});};
        card.append(button);if(state.admin){const edit=document.createElement('button');edit.type='button';edit.className='gold3d';edit.textContent='Modifier la fiche et les prix';edit.onclick=()=>editor.edit(p.id).catch(e=>message(e.message,true));card.append(edit);}list.append(card);
      }
      $('#globalCataloguePrevious').disabled=page===0;
      $('#globalCatalogueNext').disabled=(page+1)*24>=result.total;
    }catch(e){if(request===listRequest)info.textContent='Chargement impossible : '+e.message;}
  }
  const editor=initCatalogueAdmin({client,state,report:message,onSaved:async()=>{selected=null;selectedTenant=null;$('#globalCatalogueAdd').hidden=true;$('#globalCatalogueMatches').replaceChildren();await browse(0);await pending();}});
  $('#globalCatalogueBrowse').onclick=()=>void browse(0);
  $('#globalCatalogueSearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void browse(0);}};
  $('#globalCatalogueSupplier').onchange=()=>void browse(0);
  $('#globalCataloguePrevious').onclick=()=>void browse(Math.max(0,listPage-1));
  $('#globalCatalogueNext').onclick=()=>void browse(listPage+1);
  $('#globalCatalogueLookup').onclick=()=>lookup($('#globalCatalogueBarcode').value).catch(e=>message(e.message,true));
  $('#globalCatalogueStart').onclick=()=>startCamera().catch(e=>message(e.message,true));
  $('#globalCatalogueStop').onclick=()=>void stopCamera();
  $('#globalCatalogueProposal').onsubmit=e=>submitProposal(e).catch(x=>message(x.message,true));
  $('#globalCatalogueAdd').onsubmit=e=>addProduct(e).catch(x=>message(x.message,true));
  $('#globalCatalogueRefresh').onclick=()=>void pending();
  $('#globalCataloguePending').onclick=async e=>{const edit=e.target.closest('[data-global-edit]');if(edit){try{await editor.edit(edit.dataset.globalEdit);}catch(x){message(x.message,true);}return;}const b=e.target.closest('[data-global-review]');if(!b||!state.admin)return;try{const {error}=await client.from('mp_catalogue_produits').update({statut:b.dataset.globalReview}).eq('id',b.dataset.id).eq('statut','en_attente');if(error)throw error;await pending();status('Décision de modération enregistrée.');}catch(x){status(x.message,true);}};
  document.addEventListener('click',e=>{if(e.target.closest('[data-page="catalogue"]')){selected=null;selectedTenant=null;lookupRequest++;$('#globalCatalogueAdd').hidden=true;$('#globalCatalogueEditor').hidden=true;$('#globalCatalogueMatches').replaceChildren();void browse(0);if(!state.user)message('Connecte-toi pour accéder au catalogue.');const panel=$('#globalCatalogueModeration');if(panel){panel.hidden=!state.admin;if(state.admin)void pending();}}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void stopCamera();});
  return {refreshPending:pending,stopCamera};
}

