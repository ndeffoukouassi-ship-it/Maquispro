import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {generateServerCode,credentialsFromCode} from '../supabase/functions/maquis-server-code/credentials.mjs';
const source=(await readFile(new URL('../supabase/functions/maquis-server-code/index.ts',import.meta.url),'utf8')).replace(/^import.*;\n/gm,'');
const maquis='15d50c97-c1de-4019-a4d2-c27984e1ebad',uid='33d50c97-c1de-4019-a4d2-c27984e1ebad';
function harness({role='proprietaire',license=true,linkError=false,auth=true}={}){
 let handler,created=0,deleted=0,linked=0;
 const caller={auth:{getUser:async()=>({data:{user:auth?{id:uid}:null},error:auth?null:{}})},rpc:async(name,args)=>{
   if(name==='mp_role')return {data:role};
   if(name==='mp_est_actif')return {data:license};
   if(name==='mp_ajouter_membre'){assert.equal(args.p_maquis,maquis);assert.equal(args.p_role,'serveur');linked++;return {error:linkError?{}:null};}
   throw Error('RPC inattendue');
 },from:()=>({select(){return this},eq(){return this},then(resolve){resolve({count:0,error:null})}})};
 const admin={auth:{admin:{createUser:async options=>{created++;assert.equal(options.email_confirm,true);assert.equal(options.app_metadata.mp_code_server,true);return {data:{user:{id:uid}}};},deleteUser:async id=>{assert.equal(id,uid);deleted++;return {error:null};}}}};
 vm.runInNewContext(source,{createClient:(_url,key)=>key==='server-secret'?admin:caller,generateServerCode,credentialsFromCode,Response,Request,Deno:{env:{get:k=>({SUPABASE_URL:'https://example.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'server-secret'}[k])},serve:h=>handler=h}});
 return {call:(body,token=true)=>handler(new Request('https://example.invalid',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer user-token'}:{})},body:JSON.stringify(body)})),counts:()=>({created,deleted,linked})};
}
test('sans session et sans rôle propriétaire, aucune création',async()=>{
 for(const config of [{auth:false},{role:'serveur'},{role:'gerant'}]){
  const h=harness(config);const r=await h.call({action:'create',maquis,nom:'Employé'});
  assert.ok([401,403].includes(r.status));assert.equal(h.counts().created,0);
 }
 const h=harness();assert.equal((await h.call({action:'create',maquis,nom:'Employé'},false)).status,401);
});
test('licence inactive : création interdite',async()=>{
 const h=harness({license:false});assert.equal((await h.call({action:'create',maquis,nom:'Employé'})).status,403);assert.equal(h.counts().created,0);
});
test('propriétaire : code créé et accès limité au serveur',async()=>{
 const h=harness();const r=await h.call({action:'create',maquis,nom:'Employé'});assert.equal(r.status,200);
 const result=await r.json();assert.match(result.code,/^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){2}$/);assert.equal(h.counts().linked,1);assert.equal(result.email,undefined);
});
test('échec du rattachement : le compte orphelin est supprimé',async()=>{
 const h=harness({linkError:true});assert.equal((await h.call({action:'create',maquis,nom:'Employé'})).status,409);assert.equal(h.counts().deleted,1);
});
