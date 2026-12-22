import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {generateServerCode,credentialsFromCode} from '../supabase/functions/maquis-equipe/credentials.mjs';
const src=readFileSync(new URL('../supabase/functions/maquis-equipe/index.ts',import.meta.url),'utf8').replace(/^import .*$/gm,'');
function mock(direction,commercial){
 let serve,links=[];
 const caller={auth:{getUser:async()=>({data:{user:{id:'caller'}}})},rpc:async()=>({data:direction}),from:()=>({select(){return this},eq(){return this},maybeSingle:()=>({data:commercial?{}:null})})};
 const admin={auth:{admin:{inviteUserByEmail:()=>({data:{user:{id:'invite'}}}),createUser:opts=>({data:{user:{id:opts.email}}})}},from:t=>({insert:row=>{links.push([t,row]);return {};}}),rpc:(name,args)=>{links.push([name,args]);return {};}};
 vm.runInNewContext(src,{Response,generateServerCode,credentialsFromCode,createClient:(_,key)=>key==='SUPABASE_SERVICE_ROLE_KEY'?admin:caller,Deno:{env:{get:k=>k},serve:h=>serve=h}});
 return {links,call:body=>serve(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify(body)}))};
}
const staff={action:'commercial',email:'test@example.invalid',nom:'Test'};
test('la direction invite uniquement les commerciaux',async()=>{
 assert.equal((await mock(true,false).call({...staff,action:'superviseur_national'})).status,403);
 for(const action of ['commercial']){
  for(const m of [mock(false,false),mock(false,true)])assert.equal((await m.call({...staff,action})).status,403);
  const m=mock(true,false);
  assert.equal((await m.call({...staff,action})).status,200);
  assert.equal(m.links[0][0],'mp_commerciaux');
 }
});
test('le commercial crée uniquement le dossier et reçoit un code',async()=>{
 const dossier={action:'dossier',nom:'Test',prenom:'Test',maquis:'Test',ville:'Test',tel:'2250700000000',password:'dummy-password'};
 assert.equal((await mock(false,false).call(dossier)).status,403);
 for(const admin of [mock(true,false),mock(true,true)]){
  assert.equal((await admin.call(dossier)).status,403);
  assert.equal(admin.links.length,0);
 }
 const m=mock(false,true);
 const result=await (await m.call(dossier)).json();
 assert.match(result.code,/^.{4}-.{4}-.{4}$/);
 assert.equal(m.links[0][0],'mp_dossier_terrain');
 assert.equal(m.links[0][1].actor,'caller');
});
