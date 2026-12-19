// Une proposition OCR n'est jamais une validation de vente.
const ignored=new Set(['boisson','boissons','eau','minerale','mineral','jus','naturel','naturelle','drink','energy','original','classique','sans','avec','sucre','bouteille','canette','alcool','cl','ml','litre','litres']);
export function labelTokens(value){
  return String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/(\d)(ml|cl|l)\b/g,'$1 $2').match(/[a-z0-9]+/g)||[];
}
function contiguous(needle,haystack){
  return needle.length>0&&haystack.some((_,i)=>needle.every((token,j)=>haystack[i+j]===token));
}
export function matchLabelText(text,confidence,products){
  if(!Number.isFinite(confidence)||confidence<50)return {kind:'uncertain'};
  const read=labelTokens(text);
  if(!read.length)return {kind:'none'};
  const refs=(products||[]).filter(p=>p?.id&&p.actif!==false).map(p=>{
    const name=labelTokens(p.nom);
    const brand=name.find(t=>t.length>=4&&!ignored.has(t)&&/^[a-z]+$/.test(t));
    return {p,name,brand};
  }).filter(r=>r.brand);
  const brandMatches=refs.filter(r=>read.includes(r.brand));
  const exact=brandMatches.filter(r=>contiguous(r.name,read));
  // Ne pas deviner une variante de contenance ou un parfum quand le texte est incomplet.
  if(exact.length===1){
    const winner=exact[0];
    if(winner.name.length===1&&brandMatches.some(r=>r!==winner&&r.brand===winner.brand))return {kind:'ambiguous'};
    return {kind:'match',id:winner.p.id,nom:winner.p.nom,quality:'nom'};
  }
  if(exact.length>1||brandMatches.length>1)return {kind:'ambiguous'};
  if(brandMatches.length===1){
    const winner=brandMatches[0];
    // Une contenance chiffrée impose une lecture complète, même avec une marque unique.
    if(winner.name.some(t=>/^\d+$/.test(t)))return {kind:'uncertain'};
    return {kind:'match',id:winner.p.id,nom:winner.p.nom,quality:'marque'};
  }
  return {kind:'none'};
}
