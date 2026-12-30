// Lecture locale : seuls les fichiers du moteur sont téléchargés sur MaquisPro.
export async function recognizeLabelImage(image,{timeout=35000}={}){
  let worker,abandoned=false,timer;
  const run=async()=>{
    const {createWorker}=await import('tesseract.js');
    if(abandoned)throw Error('Lecture annulée.');
    const base=new URL('ocr/',document.baseURI).href;
    worker=await createWorker('fra',1,{
      workerPath:base+'worker.min.js',corePath:base,langPath:base,workerBlobURL:false,
    });
    if(abandoned){await worker.terminate();throw Error('Lecture annulée.');}
    const {data}=await worker.recognize(image);
    return {text:data.text,confidence:data.confidence};
  };
  try{
    return await Promise.race([run(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Lecture trop longue.')),timeout);})]);
  }finally{
    abandoned=true;clearTimeout(timer);
    if(worker)void worker.terminate().catch(()=>{});
  }
}
