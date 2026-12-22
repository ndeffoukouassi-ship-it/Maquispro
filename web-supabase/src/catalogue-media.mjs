const bucket='mp-catalogue';
const prefix='https://gtiupaovsgspnjbsqear.supabase.co/storage/v1/object/authenticated/'+bucket+'/';
export async function signPhotos(client,rows){
 const local=rows.filter(p=>p.photo_url?.startsWith(prefix));
 if(!local.length)return;
 const paths=local.map(p=>p.photo_url.slice(prefix.length));
 const {data}=await client.storage.from(bucket).createSignedUrls(paths,3600);
 local.forEach((p,i)=>p.photo_url=data?.[i]?.signedUrl||null);
}
export function mediaControls(client,form,stopCamera){
 const el=id=>document.getElementById(id);
 const video=el('drinkVideo'),preview=el('drinkPreview'),file=el('drinkFile'),note=el('mediaNote');
 let stream,timer,version=0,blob,localURL,processing=false;
 function stop(){
  version++;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;
  video.srcObject=null;video.hidden=el('snapDrink').hidden=el('stopDrink').hidden=true;
 }
 function reset(){
  stop();processing=false;blob=null;file.value='';note.textContent='';
  if(localURL)URL.revokeObjectURL(localURL);localURL=null;
  preview.hidden=true;preview.removeAttribute('src');
 }
 function fail(){stop();note.textContent='Caméra ou photo indisponible. Vérifiez les autorisations, choisissez une image ou saisissez le code.';}
 async function picture(source){
  stop();const token=version;processing=true;note.textContent='Préparation de la photo…';
  try{
   const bitmap=await createImageBitmap(source);
   const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
   const c=document.createElement('canvas');
   c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
   ctx.drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
   const result=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',0.84));
   if(token!==version)return;
   if(!result||result.size>2097152)throw Error();
   if(localURL)URL.revokeObjectURL(localURL);
   blob=result;localURL=URL.createObjectURL(blob);preview.src=localURL;preview.hidden=false;
   note.textContent='Photo prête à publier.';
  }catch{if(token===version)fail();}finally{processing=false;}
 }
 async function start(scan){
  stop();const token=version;note.textContent='Ouverture de la caméra…';
  try{
   await stopCamera();
   const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(token!==version||form.closest('[hidden]')){s.getTracks().forEach(t=>t.stop());return;}
   stream=s;video.srcObject=s;video.hidden=el('stopDrink').hidden=false;
   await video.play();if(token!==version)return;
   el('snapDrink').hidden=scan;note.textContent=scan?'Centrez le code-barres dans la vidéo.':'Cadrez uniquement la boisson.';
   if(!scan)return;
   const {BrowserMultiFormatReader,BarcodeFormat,DecodeHintType}=await import('@zxing/library');
   if(token!==version)return;
   const reader=new BrowserMultiFormatReader(new Map([[DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.EAN_13,BarcodeFormat.EAN_8,BarcodeFormat.UPC_A,BarcodeFormat.UPC_E]]]));
   function tick(){
    if(token!==version)return;
    let code;
    try{code=reader.decode(video).getText();}catch{}
    if(/^\d{8,14}$/.test(code)){
     form.elements.code_barres.value=code;stop();note.textContent='Code détecté · '+code;return;
    }
    timer=setTimeout(tick,250);
   }
   tick();
  }catch{if(token===version)fail();}
 }
 el('takeDrink').onclick=()=>start(false);
 el('scanDrink').onclick=()=>start(true);
 el('snapDrink').onclick=()=>{
  const canvas=document.createElement('canvas');
  canvas.width=video.videoWidth;canvas.height=video.videoHeight;
  canvas.getContext('2d').drawImage(video,0,0);void picture(canvas);
 };
 el('chooseDrink').onclick=()=>{stop();file.value='';file.click();};
 file.onchange=()=>{if(file.files[0])void picture(file.files[0]);};
 el('stopDrink').onclick=()=>{stop();note.textContent='';};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
 window.addEventListener('pagehide',stop);
 const observer=new MutationObserver(()=>{if(form.closest('[hidden]'))reset();});
 for(let parent=form;parent;parent=parent.parentElement)observer.observe(parent,{attributes:true,attributeFilter:['hidden']});
 return {stop,reset,async existing(product){
  reset();const token=version;
  if(!product.photo_url)return;
  const row={...product};await signPhotos(client,[row]);
  if(token===version&&/^https:\/\//i.test(row.photo_url)){preview.src=row.photo_url;preview.hidden=false;}
 },async upload(){
  if(processing)throw Error('Attendez la fin du traitement de la photo.');
  stop();if(!blob)return null;
  const path=crypto.randomUUID()+'.jpg',storage=client.storage.from(bucket);
  const {error}=await storage.upload(path,blob,{contentType:'image/jpeg',upsert:false});
  if(error)throw Error('Photo non enregistrée. Vérifiez votre connexion et réessayez.');
  return {url:prefix+path,discard:()=>storage.remove([path])};
 }};
}
