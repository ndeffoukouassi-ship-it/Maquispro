export const CATALOGUE_FIELDS='id,code_barres,nom,marque,categorie,volume_ml,conditionnement,photo_url,fournisseur,source_url,verification,prix_achat_reference,prix_vente_reference';
export function cleanCatalogueQuery(value){
 return String(value||'').normalize('NFKC').replace(/[%_\\]/g,' ').replace(/\s+/g,' ').trim().slice(0,80);
}
export async function loadPublishedCatalogue(client,{query='',supplier='',page=0}={}){
 let request=client.from('mp_catalogue_produits').select(CATALOGUE_FIELDS,{count:'exact'}).eq('statut','publie');
 let term=cleanCatalogueQuery(query);
 const volume=term.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*(ml|cl|l)(?=\s|$)/i);
 if(volume){
  const ml=Number(volume[1].replace(',','.'))*({ml:1,cl:10,l:1000}[volume[2].toLowerCase()]);
  if(Number.isInteger(ml)&&ml>0&&ml<=100000)request=request.eq('volume_ml',ml);
  term=term.replace(volume[0],' ').trim();
 }
 const packaging=term.match(/\b(canette|bouteille)\b/i);
 if(packaging){request=request.ilike('conditionnement','%'+packaging[1]+'%');term=term.replace(packaging[0],' ').trim();}
 for(const word of term.split(/\s+/).filter(Boolean))request=request.ilike('nom','%'+word+'%');
 if(['SOLIBRA','Brassivoire'].includes(supplier))request=request.eq('fournisseur',supplier);
 const index=Number.isSafeInteger(page)&&page>=0?page:0;
 const {data,error,count}=await request.order('nom').order('id').range(index*24,index*24+23);
 if(error)throw error;
 return {items:data||[],total:count||0,page:index};
}
export function catalogueProductTitle(p){
 return [p.nom,p.volume_ml?`${p.volume_ml/10} cl`:'',p.conditionnement||''].filter(Boolean).join(' · ');
}
export function httpsImage(value){return /^https:\/\//i.test(String(value||''))?value:null;}
