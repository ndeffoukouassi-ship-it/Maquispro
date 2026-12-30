import {mediaControls} from './catalogue-media.mjs';
import {CATALOGUE_FIELDS} from './catalogue-search.mjs';
const categories=['eau','sodas_jus','boissons_energisantes','biere','vins_spiritueux','autres'];
function optionalPrice(value,min,label){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const number=Number(value);
 if(!Number.isSafeInteger(number)||number<min||number>1000000000)throw Error(label+' invalide.');
 return number;
}
export function catalogueAdminPayload(values){
 const nom=String(values.nom||'').trim(),marque=String(values.marque||'').trim();
 const conditionnement=String(values.conditionnement||'').trim(),volume=Number(values.volume);
 const code=String(values.code_barres||'').trim(),photo=String(values.photo||'').trim(),source=String(values.source_url||'').trim();
 const fournisseur=String(values.fournisseur||'').trim(),statut=values.statut;
 if(!nom||nom.length>160)throw Error('Indiquez un nom de boisson de 1 à 160 caractères.');
 if(!categories.includes(values.categorie))throw Error('Catégorie invalide.');
 if(!Number.isInteger(volume)||volume<0||volume>100000)throw Error('Contenance invalide.');
 if(!['publie','en_attente'].includes(statut))throw Error('Statut invalide.');
 if(statut==='publie'&&(!volume||!conditionnement||/^à confirmer$/i.test(conditionnement)))throw Error('Précisez la contenance et le contenant avant de publier.');
 if(code&&!/^\d{8,14}$/.test(code))throw Error('Le code-barres vérifié doit contenir 8 à 14 chiffres.');
 for(const url of [photo,source])if(url&&!/^https:\/\//i.test(url))throw Error('Les liens doivent commencer par https://.');
 const achat=optionalPrice(values.achat,0,"Prix d’achat"),vente=optionalPrice(values.vente,1,'Prix de vente');
 return {nom,marque,categorie:values.categorie,volume_ml:volume,conditionnement,code_barres:code||null,photo_url:photo||null,fournisseur,source_url:source||null,statut,prix_achat_reference:achat,prix_vente_reference:vente,verification:statut==='publie'?'Fiche vérifiée par l’Administrateur IGC':'Fiche à compléter par l’Administrateur IGC',modifie_le:new Date().toISOString()};
}
export function publication(values){
 const row=catalogueAdminPayload({...values,statut:'publie'});
 for(const key of ['source_url','photo_url','prix_achat_reference','prix_vente_reference','marque'])delete row[key];
 return row;
}
export function initCatalogueAdmin({client,state,onSaved,report,stopCamera}){
 const $=s=>document.querySelector(s),form=$('#globalCatalogueEditor');
 const media=mediaControls(client,form,stopCamera);
 let editId=null,editorUser=null,saving=false;
 function allowed(){if(!state.user||!state.admin)throw Error('Accès Administrateur IGC requis.');}
 function open(product={}){
  allowed();if(saving)return;stopCamera();$('#saveError').textContent='';$('#catalogueFeedback').textContent='';editId=product.id||null;editorUser=state.user.id;form.reset();
  const values={nom:product.nom||'',marque:product.marque||'',categorie:product.categorie||'autres',volume:product.volume_ml||'',conditionnement:product.conditionnement||'',code_barres:product.code_barres||'',photo:product.photo_url||'',fournisseur:product.fournisseur||'',source_url:product.source_url||'',statut:product.statut||'en_attente',achat:product.prix_achat_reference??'',vente:product.prix_vente_reference??''};
  for(const [name,value] of Object.entries(values))if(form.elements[name])form.elements[name].value=value;
  $('#globalCatalogueEditorTitle').textContent=editId?'Modifier la boisson':'Ajouter une boisson au catalogue commun';
  form.hidden=false;void media.existing(product);form.scrollIntoView({behavior:'smooth',block:'start'});
 }
 async function edit(id){
  allowed();const user=state.user.id;
  const {data,error}=await client.from('mp_catalogue_produits').select(CATALOGUE_FIELDS+',statut').eq('id',id).maybeSingle();
  if(error)throw error;if(!data)throw Error('Boisson introuvable.');
  if(state.user?.id!==user||!state.admin)return;open(data);
 }
 async function save(event){
  event.preventDefault();if(saving)return;
  allowed();if(editorUser!==state.user.id)throw Error('Session modifiée. Rouvrez la fiche.');
  const values=Object.fromEntries(new FormData(form)),payload=publication(values),user=state.user.id,id=editId;
  saving=true;$('#globalCatalogueEditorSave').disabled=true;
  try{
   $('#saveError').textContent='';
   const upload=await media.upload();
   if(state.user?.id!==user||!state.admin||form.hidden||editId!==id){if(upload)await upload.discard();return;}
   if(upload)payload.photo_url=upload.url;
   let request=client.from('mp_catalogue_produits');
   request=id?request.update(payload).eq('id',id):request.insert({...payload,source_donnees:'autre',seed_reference:'ADMIN-'+crypto.randomUUID(),cree_par:user,maquis_id:null});
   const {error}=await request.select('id').single();if(error){if(upload)await upload.discard();throw Error(error.code==='23505'?'Cette boisson ou ce code-barres existe déjà.':error.message);}
   if(state.user?.id!==user||!state.admin)return;
   form.hidden=true;editId=null;
   $('#catalogueFeedback').textContent='Boisson publiée dans le catalogue commun.';$('#globalCatalogueNew').scrollIntoView({block:'center'});await onSaved();
  }finally{saving=false;$('#globalCatalogueEditorSave').disabled=false;}
 }
 $('#globalCatalogueNew').onclick=()=>{try{open();}catch(e){report(e.message,true);}};
 $('#globalCatalogueEditorCancel').onclick=()=>{if(!saving){media.reset();form.hidden=true;editId=null;}};
 form.onsubmit=e=>save(e).catch(error=>{$('#saveError').textContent=error.message;});
 return {open,edit,stop:media.stop};
}
