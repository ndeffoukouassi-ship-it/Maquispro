import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {generateServerCode,credentialsFromCode,credentialsFromCommercialCode} from '../supabase/functions/maquis-equipe/credentials.mjs';
const src=readFileSync(new URL('../supabase/functions/maquis-equipe/index.ts',import.meta.url),'utf8').replace(/^import .*$/gm,'');
function mock(direction,commercial,duplicate=false){
 let serve,links=[],created=[],deleted=[];
 const caller={auth:{getUser:async()=>({data:{user:{id:'caller'}}})},rpc:async()=>({data:direction}),from:()=>({select(){return this},eq(){return this},maybeSingle:()=>({data:commercial?{}:null})})};
 const admin={auth:{admin:{inviteUserByEmail:()=>{throw Error('Aucun e-mail ne doit être envoyé');},createUser:opts=>{created.push(opts);return {data:{user:{id:opts.email}}};},deleteUser:id=>{deleted.push(id);return {}}}},from:t=>({insert:row=>{links.push([t,row]);return duplicate?{error:{code:'23505'}}:{};}}),rpc:(name,args)=>{links.push([name,args]);return {};}};
 vm.runInNewContext(src,{Response,generateServerCode,credentialsFromCode,credentialsFromCommercialCode,createClient:(_,key)=>key==='SUPABASE_SERVICE_ROLE_KEY'?admin:caller,Deno:{env:{get:k=>k},serve:h=>serve=h}});
 return {links,created,deleted,call:body=>serve(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify(body)}))};
}
const staff={action:'commercial',nom:'Test',prenom:'Example',tel:'2250700000000'};
test('la direction crée uniquement les commerciaux par code',async()=>{
 assert.equal((await mock(true,false).call({...staff,action:'superviseur_national'})).status,403);
 for(const action of ['commercial']){
  for(const m of [mock(false,false),mock(false,true)])assert.equal((await m.call({...staff,action})).status,403);
  const m=mock(true,false);
  const res=await m.call({...staff,action});
  assert.equal(res.status,200);
  const {code}=await res.json();
  assert.match(code,/^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
  const credentials=await credentialsFromCommercialCode(code);
  assert.equal(m.created[0].email,credentials.email);
  assert.equal(m.created[0].password,credentials.password);
  assert.equal(m.created[0].email_confirm,true);
  assert.equal(m.created[0].app_metadata.mp_code_commercial,true);
  assert.equal(m.links[0][0],'mp_commerciaux');
  assert.equal(m.links[0][1].nom,'Test Example');
  assert.equal(m.links[0][1].telephone,staff.tel);
  assert.ok(!('code' in m.links[0][1]));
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

test('numéro incorrect et doublon : pas de commercial supplémentaire',async()=>{
 const invalid=mock(true,false);
 assert.equal((await invalid.call({...staff,tel:'12345'})).status,400);
 assert.equal(invalid.created.length,0);
 const dup=mock(true,false,true);
 assert.equal((await dup.call(staff)).status,409);
 assert.equal(dup.created.length,1);
 assert.equal(dup.deleted[0],dup.created[0].email);
});
