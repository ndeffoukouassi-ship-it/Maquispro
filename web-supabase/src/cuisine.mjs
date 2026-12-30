import {cuisineProducts,matchCuisineProduct,cuisineProductAction} from './cuisine-products.mjs';

// Les produits alimentaires conservent leurs unités ; les plats sont vendus
// en portions. Tous les montants et débits réels sont calculés par PostgreSQL.
export function mergeCuisineSummary(drinks={},cuisine={}){
 const s=cuisine.stats||{};
 const sum=(key)=>(Number(drinks[key])||0)+(Number(s[key])||0);
 return {...drinks,nombreVentes:sum('nombreVentes'),recettes:sum('recettes'),
  beneficeBrut:sum('beneficeBrut'),...(s.pertes!==undefined?{pertesCuisine:Number(s.pertes)||0}:{}),
  beneficeNetEstime:(Number(drinks.beneficeNetEstime)||0)+(Number(s.beneficeBrut)||0)-(Number(s.pertes)||0)};
}
export function cuisineSalePreview(plat,portions){
 const n=Number(portions);
 if(!plat||!Number.isInteger(n)||n<1||n>1000)throw Error('Choisis un plat et un nombre de portions valide.');
 if(n>Number(plat.disponible))throw Error('Stock insuffisant : '+plat.disponible+' portion(s) disponible(s).');
 return Number(plat.prix)*n;
}
export function mergeCuisineHistory(drinks=[],food=[]){
 return [...drinks,...food.map(x=>({...x,nom_boisson:x.nom_boisson+' × '+x.portions+' (Cuisine)'}))]
 .sort((a,b)=>new Date(b.cree_le)-new Date(a.cree_le)).slice(0,60);
}
export function initCuisine({$,state,rpc,refresh,showPage,esc,money,errorText,salesReady}){
 let pending=null,busy=false,epoch=0,current=null,renderedIngredients='',renderedProducts='';
 const mode=()=>current?.mode||'boissons';
 const available=()=>current&&mode()!=='boissons';
 const owner=()=>state.role==='proprietaire';
 const manager=()=>owner()||state.role==='gerant';
 const forms=['cuisineConfig','cuisineSale','cuisineIngredient','cuisineAchat','cuisinePlat','cuisinePerte','cuisineInventory'];
 const el=id=>$('#'+id);
 const notify=(message,bad=false)=>{el('cuisineMessage').textContent=message;el('cuisineMessage').classList.toggle('bad',bad)};
 const notifyForm=(form,message,bad=false)=>{
  notify(message,bad);
  const feedback=form.querySelector('.cuisine-feedback');
  if(feedback){feedback.textContent=message;feedback.classList.toggle('bad',bad);}
 };
 const qty=x=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3}).format(Number(x)||0);
 const when=x=>new Date(x).toLocaleString('fr-FR',{timeZone:'Africa/Abidjan'});
 const unit=x=>({piece:'pièce',portion:'portion',kg:'kg',litre:'L'}[x]||x);
 const data=f=>Object.fromEntries(new FormData(f));
 function options(select,opts,placeholder){
  const previous=select.value;
  select.innerHTML='<option value="">'+esc(placeholder)+'</option>'+opts.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.label)+'</option>').join('');
  if(opts.some(x=>x.id===previous))select.value=previous;
 }
 function reset(){
  epoch++;pending=null;busy=false;current=null;renderedIngredients='';renderedProducts='';
  for(const f of forms){el(f).reset();el(f).querySelectorAll('button').forEach(b=>b.disabled=false);const feedback=el(f).querySelector('.cuisine-feedback');if(feedback)feedback.textContent='';}
  el('cuisineMessage').textContent='';el('cuisineContent').hidden=true;el('cuisineConfig').hidden=true;
  for(const id of ['cuisineProducts','cuisineStockRows','cuisineSaleTotal','cuisineRecipeFields','cuisineCountFields','cuisineSummary','cuisineMovements','cuisineInventories','cuisineSales'])el(id).textContent='';
  for(const f of ['cuisineSale','cuisineAchat','cuisinePerte','cuisinePlat'])el(f).elements.id.innerHTML='';
  $('[data-page="cuisine"]').hidden=true;
 }
 function syncNav(){
  const kitchen=$('[data-page="cuisine"]');
  kitchen.hidden=!(current&&(owner()||available()));
  for(const name of ['scan','stock','catalogue','inventaire']){
   const b=$('#appPanel [data-page="'+name+'"]');
   b.hidden=mode()==='restauration'||(state.role==='serveur'&&!['scan','stock'].includes(name));
  }
  el('quick').hidden=state.role==='serveur'||mode()==='restauration';
  if(!el('page-cuisine').hidden&&kitchen.hidden)showPage('scan');
  if(mode()==='restauration'&&['scan','stock','catalogue','inventaire'].some(x=>!el('page-'+x).hidden))showPage('cuisine');
 }
 function updatePreview(){
  const f=el('cuisineSale'),p=current?.plats?.find(x=>x.id===f.elements.id.value);
  const real=salesReady&&current?.ventes_actives;
  const b=f.querySelector('button[type=submit]');
  b.textContent=real?'Valider la vente':'Simuler la vente (sans débit)';
  try{
   const total=cuisineSalePreview(p,f.elements.portions.value);
   el('cuisineSaleTotal').textContent=money(p.prix)+' / portion · '+(real?'Total : ':'Total test : ')+money(total)+' · '+p.disponible+' portion(s) disponibles';
   b.disabled=busy||!current?.actif;
  }catch(e){el('cuisineSaleTotal').textContent=f.elements.id.value?e.message:'Choisis un plat disponible.';b.disabled=busy||!pending;}
 }
 function recipeFields(){
  const f=el('cuisinePlat'),p=current?.plats?.find(x=>x.id===f.elements.id.value);
  for(const input of el('cuisineRecipeFields').querySelectorAll('input'))input.value=p?.recette?.[input.name]??'';
  f.elements.nom.value=p?.nom||'';f.elements.prix.value=p?.prix||'';
 }
 function productPhoto(product){
  return product?'<span class="cuisine-photo cuisine-photo-'+product.key+'" aria-hidden="true"></span>':'';
 }
 function renderProducts(ingredients){
  const signature=JSON.stringify([owner(),ingredients.map(i=>[i.id,i.nom])]);
  if(signature===renderedProducts)return;
  renderedProducts=signature;
  const labels={create:'Ajouter',purchase:'Approvisionner',choose:'Choisir la référence',unavailable:'À créer par le propriétaire'};
  el('cuisineProducts').innerHTML=cuisineProducts.map(p=>{
   const action=cuisineProductAction(p.key,ingredients,owner());
   return '<button type="button" class="cuisine-product" data-product="'+p.key+'"'+(action.kind==='unavailable'?' disabled':'')+'>'+productPhoto(p)+'<strong>'+esc(p.name)+'</strong><small>'+labels[action.kind]+'</small></button>';
  }).join('');
 }
 function selectProduct(key){
  if(!available()||!manager()||busy)return;
  const action=cuisineProductAction(key,current.ingredients||[],owner());
  if(action.kind==='unavailable')return;
  if(action.kind==='create'){
   const form=el('cuisineIngredient');
   form.elements.nom.value=action.product.name;
   form.elements.unite.value=action.product.unit;
   form.scrollIntoView({block:'start'});form.elements.nom.focus({preventScroll:true});
   notifyForm(form,'Vérifiez l’unité et le seuil avant d’ajouter le produit.');
   return;
  }
  const form=el('cuisineAchat');
  const next=action.kind==='purchase'?action.ingredient.id:'';
  if(form.elements.id.value!==next){form.elements.quantite.value='';form.elements.cout.value='';}
  form.elements.id.value=next;
  form.scrollIntoView({block:'start'});
  (action.kind==='purchase'?form.elements.quantite:form.elements.id).focus({preventScroll:true});
  notifyForm(form,action.kind==='choose'?'Plusieurs références correspondent : sélectionnez le produit exact.':'Saisissez la quantité achetée et le prix par unité.');
 }
 function render(snapshot){
  current=snapshot;syncNav();
  el('cuisineConfig').hidden=!current||!owner();
  el('cuisineContent').hidden=!available();
  if(!current)return;
  // Ne pas écraser un choix de configuration en cours.
  if(document.activeElement!==el('cuisineConfig').elements.mode)el('cuisineConfig').elements.mode.value=mode();
  if(!available())return;
  const ing=current.ingredients||[],plats=current.plats||[];
  el('cuisineManager').hidden=!manager();el('cuisineIngredient').hidden=!owner();el('cuisinePlat').hidden=!owner();
  options(el('cuisineSale').elements.id,plats.map(p=>({id:p.id,label:p.nom})),'Choisir un plat');
  updatePreview();
  if(manager()){
   renderProducts(ing);
   const opts=ing.map(i=>({id:i.id,label:i.nom+' ('+unit(i.unite)+')'}));
   for(const f of ['cuisineAchat','cuisinePerte'])options(el(f).elements.id,opts,'Choisir un produit');
   options(el('cuisinePlat').elements.id,plats.map(p=>({id:p.id,label:p.nom})),'Nouveau plat');
   el('cuisineStockRows').innerHTML=ing.length?ing.map(i=>'<tr><td><span class="cuisine-stock-name">'+productPhoto(matchCuisineProduct(i.nom))+esc(i.nom)+'</span></td><td>'+qty(i.stock)+' '+esc(unit(i.unite))+'</td><td>'+money(i.cout)+'</td><td class="'+(Number(i.stock)<=Number(i.seuil)?'cuisine-alert':'')+'">'+(Number(i.stock)<=Number(i.seuil)?'Stock faible':'Disponible')+'</td></tr>').join(''):'<tr><td colspan="4">Aucun produit alimentaire enregistré.</td></tr>';
   // Conserver les saisies pendant les rafraîchissements automatiques.
   const signature=JSON.stringify(ing.map(i=>[i.id,i.nom,i.unite]));
   if(signature!==renderedIngredients){
    renderedIngredients=signature;
    for(const id of ['cuisineRecipeFields','cuisineCountFields']){
     const target=el(id);
     const before=Object.fromEntries([...target.querySelectorAll('input')].map(x=>[x.name,x.value]));
     target.innerHTML=ing.map(i=>'<label>'+esc(i.nom)+' ('+esc(unit(i.unite))+')<input name="'+esc(i.id)+'" type="number" min="0" max="1000000" step="'+(['portion','piece'].includes(i.unite)?'1':'0.001')+'" placeholder="Quantité"></label>').join('');
     for(const input of target.querySelectorAll('input'))input.value=before[input.name]??(id==='cuisineRecipeFields'?plats.find(p=>p.id===el('cuisinePlat').elements.id.value)?.recette?.[input.name]??'':'');
    }
   }
   const s=current.stats||{};
   el('cuisineSummary').innerHTML='<div>Portions vendues<br><b>'+qty(s.nombreVentes)+'</b></div><div>Recettes<br><b>'+money(s.recettes)+'</b></div><div>Marge brute estimée<br><b>'+money(s.beneficeBrut)+'</b></div><div>Pertes estimées<br><b>'+money(s.pertes)+'</b></div>';
   el('cuisineMovements').innerHTML=(current.mouvements||[]).map(x=>'<p><b>'+esc(x.nom)+'</b> · '+esc(x.type)+' : '+qty(x.quantite)+' '+esc(unit(x.unite))+' · '+esc(x.motif||'')+' <small>'+esc(when(x.cree_le))+'</small></p>').join('')||'<p>Aucun mouvement.</p>';
   el('cuisineInventories').innerHTML=(current.inventaires||[]).map(x=>'<details><summary>'+esc(x.periode)+' · '+esc(when(x.cree_le))+'</summary>'+x.lignes.map(l=>'<p>'+esc(l.nom)+' : '+qty(l.compte)+' compté(s) / '+qty(l.theorique)+' théorique(s) '+esc(unit(l.unite))+' · écart '+qty(l.ecart)+'</p>').join('')+'</details>').join('')||'<p>Aucun inventaire.</p>';
  }
  el('cuisineSales').innerHTML=(current.ventes||[]).map(x=>'<p><b>'+esc(x.nom_boisson)+'</b> × '+qty(x.portions)+' — '+money(x.prix_vente)+' <small>'+esc(when(x.cree_le))+'</small></p>').join('')||'<p>Aucune vente récente.</p>';
 }
 async function submit(form,action,payload,success){
  if(busy||!state.tenant)return;
  if(!current?.actif)return notifyForm(form,'Licence inactive.',true);
  const context=epoch,tenant=state.tenant;
  busy=true;form.querySelector('button[type=submit]').disabled=true;notifyForm(form,'Enregistrement en cours…');
  try{
   const result=await rpc('mp_cuisine',{p_maquis:tenant,p_action:action,p_data:payload});
   if(context!==epoch||tenant!==state.tenant)return;
   notifyForm(form,typeof success==='function'?success(result):success);
   if(action==='vendre')pending=null;
   if(!['configurer','vendre'].includes(action))form.reset();
   if(action==='plat')recipeFields();
   await refresh();
  }catch(e){if(context===epoch){if(action==='vendre'&&/^(P0001|22|23|42501)/.test(e.code||''))pending=null;notifyForm(form,errorText(e),true);}}
  finally{if(context===epoch){busy=false;form.querySelector('button[type=submit]').disabled=false;updatePreview();}}
 }
 function bind(){
  el('cuisineProducts').addEventListener('click',e=>{
   const button=e.target.closest('button[data-product]');
   if(button&&!button.disabled)selectProduct(button.dataset.product);
  });
  for(const id of forms){
   const feedback=document.createElement('p');feedback.className='result cuisine-feedback';
   feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
   el(id).append(feedback);
  }
  const f=el('cuisineSale');
  f.addEventListener('input',updatePreview);
  f.onsubmit=e=>{
   e.preventDefault();if(busy||!available())return;
   const d=data(f),p=current.plats.find(x=>x.id===d.id);
   const key=JSON.stringify(d);
   if(pending&&pending.key!==key)return notifyForm(f,'Une vente reste à confirmer. Resaisis les mêmes paramètres avant une nouvelle vente.',true);
   if(!pending){
    let total;try{total=cuisineSalePreview(p,d.portions);}catch(e){return notifyForm(f,e.message,true);}
    if(!salesReady||!current.ventes_actives)return notifyForm(f,'TEST : '+p.nom+' × '+d.portions+' — '+money(total)+'. Aucun stock ni aucune recette modifiés.');
    if(!window.confirm('Confirmer '+d.portions+' portion(s) de '+p.nom+' pour '+money(total)+' ?'))return;
    pending={key,operation:crypto.randomUUID(),prix:p.prix};
   }
   void submit(f,'vendre',{...d,operation:pending.operation,prix:pending.prix},r=>(r.duplicata?'Vente déjà confirmée':'Vente enregistrée')+' : '+r.nom+' — '+money(r.total));
  };
  el('cuisineConfig').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,'configurer',data(e.currentTarget),'Configuration enregistrée.')};
  for(const [id,action,message] of [['cuisineIngredient','ingredient','Produit créé.'],['cuisineAchat','achat','Approvisionnement enregistré.'],['cuisinePerte','perte','Perte enregistrée.']]){
   el(id).onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,action,data(e.currentTarget),message)};
  }
  el('cuisinePlat').elements.id.onchange=recipeFields;
  el('cuisinePlat').onsubmit=e=>{
   e.preventDefault();const f=e.currentTarget,d=data(f),recette={};
   for(const input of el('cuisineRecipeFields').querySelectorAll('input'))if(input.value!==''&&Number(input.value)>0)recette[input.name]=input.value;
   if(!Object.keys(recette).length)return notifyForm(f,'Ajoute au moins un ingrédient à la recette.',true);
   void submit(f,'plat',{id:d.id,nom:d.nom,prix:d.prix,recette},'Plat enregistré.');
  };
  el('cuisineInventory').onsubmit=e=>{
   e.preventDefault();const f=e.currentTarget,comptages={};
   for(const input of el('cuisineCountFields').querySelectorAll('input'))if(input.value!=='')comptages[input.name]=input.value;
   if(!Object.keys(comptages).length)return notifyForm(f,'Saisis au moins un comptage physique.',true);
   void submit(f,'inventaire',{periode:f.elements.periode.value,comptages},'Inventaire enregistré ; stock inchangé.');
  };
 }
 return {bind,reset,render,mode};
}
