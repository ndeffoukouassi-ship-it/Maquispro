const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function productLabel(product){
 const volume=product.volume_ml?` ${product.volume_ml/10} cl`:'';
 const packaging=product.packaging==='À confirmer'?'emballage à vérifier':product.packaging;
 return `${product.name}${volume} · ${packaging}`;
}
export function filterCatalogue(items,query='',supplier=''){
 const words=normalize(query).split(/\s+/).filter(Boolean);
 return items.filter(p=>(!supplier||p.supplier===supplier)&&words.every(word=>normalize(`${productLabel(p)} ${p.category} ${p.supplier}`).includes(word)));
}
export function validateSelection(items,id,products){
 const selected=items.find(p=>p.id===id);
 if(!selected||!Number.isInteger(selected.volume_ml)||selected.volume_ml<=0)throw Error('Référence incomplète : vérifiez la contenance avant de l’ajouter manuellement.');
 if(products.some(p=>p.catalogueId===id||normalize(p.name)===normalize(productLabel(selected))))throw Error('Cette référence est déjà dans le stock. Utilisez Nouvel approvisionnement.');
 return selected;
}
export function mountCatalogue(data,{getProducts,select}){
 if(data.schema_version!==1||!Array.isArray(data.products)||!Array.isArray(data.candidates))throw Error('Catalogue invalide');
 const all=[...data.products,...data.candidates];
 const target=document.querySelector('#centralCatalogue'),status=document.querySelector('#catalogueStatus');
 let limit=12;
 const draw=()=>{
  const found=filterCatalogue(all,document.querySelector('#catalogueSearch').value,document.querySelector('#catalogueSupplier').value);
  target.replaceChildren();
  status.textContent=`${found.length} référence(s) trouvée(s) — ${data.products.length} fiches avec contenance, ${data.candidates.length} références à compléter.`;
  for(const p of found.slice(0,limit)){
   const row=document.createElement('div');row.className='rowline';
   const description=document.createElement('span');
   const title=document.createElement('strong');title.textContent=productLabel(p);description.append(title,document.createElement('br'));
   const detail=document.createElement('small');detail.textContent=`${p.supplier} · ${p.category} · ${p.validation_status}`;description.append(detail);
   if(p.image_url&&/^https:\/\//.test(p.image_url)){
    const img=document.createElement('img');img.src=p.image_url;img.alt=productLabel(p);img.width=48;img.height=72;img.loading='lazy';img.style.objectFit='contain';img.addEventListener('error',()=>img.remove(),{once:true});row.append(img);
   }
   const button=document.createElement('button');button.type='button';button.className='gold-button';
   const incomplete=!data.products.includes(p),existing=getProducts().some(x=>x.catalogueId===p.id);
   button.textContent=incomplete?'À compléter':existing?'Déjà ajouté':'Choisir';button.disabled=incomplete||existing;
   button.addEventListener('click',()=>select(p));row.append(description,button);target.append(row);
  }
  if(found.length>limit){const more=document.createElement('button');more.type='button';more.className='link-button';more.textContent='Afficher davantage';more.onclick=()=>{limit+=12;draw();};target.append(more);}
 };
 for(const id of ['#catalogueSearch','#catalogueSupplier'])document.querySelector(id).addEventListener('input',()=>{limit=12;draw();});
 document.querySelector('#newProduct').addEventListener('submit',()=>queueMicrotask(draw));
 document.querySelector('#resetDemo').addEventListener('click',()=>queueMicrotask(draw));
 draw();
 return {validateSelection:(id,products)=>validateSelection(data.products,id,products)};
}
