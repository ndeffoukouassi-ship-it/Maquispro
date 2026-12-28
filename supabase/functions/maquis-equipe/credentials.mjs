const ALPHABET='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function normalizeServerCode(value){
  const code=String(value??'').toUpperCase().replace(/[ -]/g,'');
  if(!/^[0-9A-HJKMNP-TV-Z]{12}$/.test(code))throw Error('Code serveur invalide.');
  return code;
}
export function generateServerCode(){
  const random=crypto.getRandomValues(new Uint8Array(12));
  const code=Array.from(random,b=>ALPHABET[b&31]).join('');
  return code.match(/.{4}/g).join('-');
}
export async function credentialsFromCode(value){
  const code=normalizeServerCode(value);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('maquispro-server-v1:'+code));
  const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  return {email:'s.'+hash.slice(0,40)+'@serveurs.maquispro.example',password:'Mp!'+code+'7a'};
}

export async function credentialsFromCommercialCode(value){
  const code=normalizeServerCode(value);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('maquispro-commercial-v1:'+code));
  const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  return {email:'c.'+hash.slice(0,40)+'@commerciaux.maquispro.example',password:'Mc!'+code+'7a'};
}
