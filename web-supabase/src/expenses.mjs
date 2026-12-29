import {recognizeLabelImage} from './label-ocr.mjs';
import {parseReceiptTotal} from './receipt-total.mjs';

const BUCKET='mp-recus-depenses';
const MAX_BYTES=1200000;
const canManage=role=>['proprietaire','gerant'].includes(role);
async function compressedReceipt(file){
 if(!file||!file.type.startsWith('image/')||file.size>20*1024*1024)throw Error('Choisissez une photo JPEG ou PNG de moins de 20 Mo.');
 const source=URL.createObjectURL(file);
 try{
   const image=new Image();
   image.src=source;
   await image.decode();
   if(!image.naturalWidth||!image.naturalHeight)throw Error('Photo illisible.');
   const canvas=document.createElement('canvas');
   for(const [max,quality] of [[2000,.82],[1500,.72],[1200,.67]]){
     const scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));
     canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
     canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
     const ctx=canvas.getContext('2d');
     if(!ctx)throw Error('Impossible de préparer la photo.');
     ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
     ctx.drawImage(image,0,0,canvas.width,canvas.height);
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
     if(blob&&blob.size<=MAX_BYTES&&blob.type==='image/jpeg')return blob;
   }
   throw Error('Photo trop volumineuse. Recadrez le reçu et réessayez.');
 }finally{URL.revokeObjectURL(source);}
}
export function initExpenses({$,client,state,rpc,assertOnline,refresh,esc,money,errorText}){
 let draft=null,photo=null,photoUrl='',viewerUrl='',reading=false,saving=false,uploaded=false,version=0,viewerVersion=0,historyVersion=0,rows=[],limit=60;
 const el=id=>$('#'+id);
 const form=()=>el('expenseForm');
 const msg=(message,bad=false)=>{el('expenseStatus').textContent=message;el('expenseStatus').classList.toggle('bad',bad);};
 const permitted=()=>!!client&&!!state.user&&!!state.tenant&&canManage(state.role);
 const same=(gen,tenant)=>state.generation===gen&&state.tenant===tenant&&permitted();
 function clearViewer(){
   viewerVersion++;
   if(viewerUrl)URL.revokeObjectURL(viewerUrl);
   viewerUrl='';el('receiptViewerImage').removeAttribute('src');el('receiptViewer').hidden=true;
 }
 function cleanPhoto(){
   if(photoUrl)URL.revokeObjectURL(photoUrl);
   photoUrl='';photo=null;
   el('expenseReceiptPreview').removeAttribute('src');el('expenseReceiptPreview').hidden=true;
   el('expenseReceiptRemove').hidden=true;el('expenseReceiptRead').hidden=true;
 }
 function controls(){
   el('expenseReceiptFile').disabled=saving||!!draft;
   el('expenseReceiptRemove').disabled=saving||!!draft;
   el('expenseReceiptRead').disabled=reading||saving||!!draft;
   el('expenseSave').disabled=saving||reading;
 }
 function reset(){
   version++;historyVersion++;reading=false;saving=false;uploaded=false;draft=null;rows=[];limit=60;
   cleanPhoto();clearViewer();form().reset();controls();
   el('expenseHistory').textContent='';el('expenseMore').hidden=true;msg('');
 }
 async function readPhoto(){
   if(!photo||reading||saving||draft||!permitted())return;
   const gen=state.generation,tenant=state.tenant,v=version,blob=photo;
   reading=true;controls();msg('Lecture du montant en cours…');
   try{
     const result=await recognizeLabelImage(blob,{timeout:35000});
     if(!same(gen,tenant)||v!==version)return;
     const amount=Number(result.confidence)>=55?parseReceiptTotal(result.text):null;
     if(amount===null){msg('Total incertain. Saisissez le montant à partir du reçu. La photo reste prête.');return;}
     const field=form().elements.montant;
     if(!field.value)field.value=String(amount);
     msg('Montant détecté : '+money(amount)+'. Vérifiez ou corrigez avant de valider.');
   }catch(e){if(same(gen,tenant)&&v===version)msg('Lecture automatique indisponible. Saisissez le montant ; la photo reste prête.');}
   finally{if(same(gen,tenant)&&v===version){reading=false;controls();}}
 }
 async function selectPhoto(file){
   if(!file||!permitted()||saving||draft)return;
   version++;const gen=state.generation,tenant=state.tenant,v=version;
   cleanPhoto();reading=true;controls();msg('Préparation de la photo…');
   try{
     const blob=await compressedReceipt(file);
     if(!same(gen,tenant)||v!==version)return;
     photo=blob;photoUrl=URL.createObjectURL(blob);
     el('expenseReceiptPreview').src=photoUrl;el('expenseReceiptPreview').hidden=false;
     el('expenseReceiptRemove').hidden=false;el('expenseReceiptRead').hidden=false;
     reading=false;controls();
     await readPhoto();
   }catch(e){if(same(gen,tenant)&&v===version){reading=false;el('expenseReceiptFile').value='';controls();msg('Photo non chargée : '+errorText(e),true);}}
 }
 async function save(e){
   e.preventDefault();
   if(!permitted()||saving||reading)return;
   const f=form(),gen=state.generation,tenant=state.tenant,user=state.user.id;
   const libelle=f.elements.libelle.value.trim(),montant=Number(f.elements.montant.value);
   if(!libelle||libelle.length>140||!Number.isSafeInteger(montant)||montant<1||montant>1000000000)return msg('Vérifiez le motif et le montant.',true);
   if(draft&&(draft.libelle!==libelle||draft.montant!==montant))return msg('Une validation précédente est incertaine. Rétablissez le motif et le montant précédents puis réessayez.',true);
   if(!draft)draft={id:crypto.randomUUID(),libelle,montant,blob:photo};
   const d=draft,path=d.blob?tenant+'/'+user+'/'+d.id+'.jpg':null;
   saving=true;controls();msg(path?'Enregistrement du justificatif et de la dépense…':'Enregistrement de la dépense…');
   try{
     assertOnline();
     if(path&&!uploaded){
       const bucket=client.storage.from(BUCKET);
       const {error}=await bucket.upload(path,d.blob,{contentType:'image/jpeg',upsert:false});
       if(error){
         // Une réponse réseau perdue peut masquer un upload réussi. Pas d'écrasement.
         const known=await bucket.download(path);
         if(known.error||!known.data)throw error;
       }
       if(!same(gen,tenant))return;
       uploaded=true;
     }
     if(!same(gen,tenant))return;
     await rpc('mp_enregistrer_depense',{p_maquis:tenant,p_operation:d.id,p_libelle:libelle,p_montant:montant,p_recu_path:path});
     if(!same(gen,tenant))return;
     draft=null;uploaded=false;f.reset();cleanPhoto();
     msg(path?'Dépense enregistrée avec son reçu.':'Dépense enregistrée.');
     await refresh();
     await load();
   }catch(err){
     if(same(gen,tenant)){
       // Le même identifiant rend une relance sans doublon, même si la réponse a été perdue.
       msg('Enregistrement non confirmé : '+errorText(err)+' Réessayez sans changer le motif ni le montant.',true);
     }
   }finally{if(same(gen,tenant)){saving=false;controls();}}
 }
 function render(){
   el('expenseHistory').innerHTML=rows.length?rows.map(d=>
     '<article class="expense-history-row"><div><strong>'+esc(d.libelle)+'</strong><small>'+esc(new Date(d.cree_le).toLocaleString('fr-FR',{timeZone:'Africa/Abidjan'}))+'</small></div><div><strong>'+money(d.montant)+'</strong>'+
     (d.recu_path?'<button class="minor" type="button" data-receipt-id="'+esc(d.id)+'">Voir le reçu</button>':'<small>Sans justificatif</small>')+'</div></article>'
   ).join(''):'<p>Aucune dépense enregistrée.</p>';
   el('expenseMore').hidden=rows.length<limit||limit>=600;
 }
 async function load(){
   if(!permitted())return;
   const gen=state.generation,tenant=state.tenant,request=++historyVersion;
   try{
     const {data,error}=await client.from('mp_depenses').select('id,libelle,montant,cree_le,recu_path').eq('maquis_id',tenant).order('cree_le',{ascending:false}).order('id',{ascending:false}).limit(limit);
     if(error)throw error;
     if(!same(gen,tenant)||request!==historyVersion)return;
     rows=data||[];render();
   }catch(e){if(same(gen,tenant)&&request===historyVersion)el('expenseHistory').textContent='Historique indisponible. Réessayez.';}
 }
 async function openReceipt(id){
   if(!permitted())return;
   const d=rows.find(row=>row.id===id&&row.recu_path);if(!d)return;
   clearViewer();const gen=state.generation,tenant=state.tenant,v=viewerVersion;
   try{
     const {data,error}=await client.storage.from(BUCKET).download(d.recu_path);
     if(error||!data)throw error||Error('Reçu introuvable.');
     if(!same(gen,tenant)||v!==viewerVersion)return;
     viewerUrl=URL.createObjectURL(data);
     el('receiptViewerTitle').textContent=d.libelle+' — '+money(d.montant);
     el('receiptViewerImage').src=viewerUrl;el('receiptViewer').hidden=false;
     el('receiptViewer').scrollIntoView({block:'nearest',behavior:'smooth'});
   }catch(e){if(same(gen,tenant)&&v===viewerVersion)msg('Reçu inaccessible : '+errorText(e),true);}
 }
 function bind(){
   form().onsubmit=save;
   el('expenseReceiptFile').onchange=e=>void selectPhoto(e.currentTarget.files[0]);
   el('expenseReceiptRemove').onclick=()=>{
     if(draft||saving)return;
     version++;reading=false;cleanPhoto();el('expenseReceiptFile').value='';controls();msg('');
   };
   el('expenseReceiptRead').onclick=()=>void readPhoto();
   el('expenseHistory').onclick=e=>{const b=e.target.closest('[data-receipt-id]');if(b)void openReceipt(b.dataset.receiptId);};
   el('expenseViewerClose').onclick=clearViewer;
   el('expenseHistoryRefresh').onclick=()=>void load();
   el('expenseMore').onclick=()=>{limit=Math.min(limit+60,600);void load();};
 }
 return {bind,reset,load};
}
