import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {generateServerCode,credentialsFromCode} from '../supabase/functions/maquis-acces-direction/credentials.mjs';
const source=readFileSync(new URL('../supabase/functions/maquis-acces-direction/index.ts',import.meta.url),'utf8').replace(/^import .*$/gm,'');
const MAQUIS='10000000-0000-4000-8000-000000000001',OWNER='owner-test',MANAGER='manager-test';
const phone='2250700000000';
function setup({direction=true,user=true,duplicate=false,manager=true,foreignRole=false,updateError=false}={}){
 let handler,updates=[],rpcCalls=[],reads=[];
 const rows={
  mp_maquis:[{id:MAQUIS,nom:'Maquis test',ville:'Bouaké',telephone:phone,statut:'actif',periode_abonnement:'gratuit',proprietaire_uid:OWNER}],
  mp_membres:[{maquis_id:MAQUIS,user_id:OWNER,role:'proprietaire',actif:true},...(manager?[{maquis_id:MAQUIS,user_id:MANAGER,role:'gerant',actif:true}]:[]),...(foreignRole?[{maquis_id:'other',user_id:MANAGER,role:'serveur',actif:true}]:[])],
  mp_igc_admins:[],mp_commerciaux:[]
 };
 if(duplicate)rows.mp_maquis.push({id:'other',telephone:'2250100000000',proprietaire_uid:'other-owner'});
 const query=table=>{
   reads.push(table);let results=[...(rows[table]||[])];let count=false;
   const q={select(_s,o){count=!!o?.count;return q;},eq(k,v){results=results.filter(r=>r[k]===v);return q;},neq(k,v){results=results.filter(r=>r[k]!==v);return q;},limit(n){results=results.slice(0,n);return q;},maybeSingle:async()=>({data:results[0]||null,error:null}),then(resolve){return Promise.resolve({data:results,count:count?results.length:null,error:null}).then(resolve);}};return q;
 };
 const caller={auth:{getUser:async()=>({data:{user:user?{id:'direction'}:null}})},rpc:async()=>({data:direction})};
 const admin={from:query,auth:{admin:{getUserById:async(id)=>({data:{user:{id,email:id===OWNER?'p.'+phone+'@proprietaires.maquispro.example':'s.test@serveurs.maquispro.example',app_metadata:{nom:'Test'}}}}),updateUserById:async(id,attrs)=>{updates.push({id,attrs});return {error:updateError?{}:null};}}},rpc:async(name,args)=>{rpcCalls.push({name,args});return {data:name==='mp_direction_acces_statut'?(args.p_action==='suspendre'?'suspendu':'actif'):true};}};
 vm.runInNewContext(source,{Response,crypto,generateServerCode,credentialsFromCode,createClient:(_,key)=>key==='SUPABASE_SERVICE_ROLE_KEY'?admin:caller,Deno:{env:{get:k=>k},serve:h=>handler=h}});
 return {updates,rpcCalls,reads,call:body=>handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify({maquis:MAQUIS,...body})}))};
}
test('La direction seule peut lire et modifier les accès',async()=>{
 for(const [opts,status] of [[{direction:false},403],[{user:false},401]]){
  const m=setup(opts);
  for(const action of ['lire','telephone','mot_de_passe','code_gerant','suspendre','reactiver'])assert.equal((await m.call({action})).status,status);
  assert.equal(m.reads.length,0);assert.equal(m.updates.length,0);
 }
 const m=setup();const read=await (await m.call({action:'lire'})).json();
 assert.equal(read.telephone,phone);assert.equal(read.gerant,true);assert.equal(read.secret,undefined);
});
test('Le téléphone est normalisé par le client, vérifié sur le serveur et aucun identifiant arbitraire n’est accepté',async()=>{
 const m=setup();
 assert.equal((await m.call({action:'telephone',telephone:'2250100000000',ancien_telephone:'stale'})).status,409);
 assert.equal((await m.call({action:'telephone',telephone:'123',ancien_telephone:phone})).status,400);
 const res=await m.call({action:'telephone',telephone:'2250100000000',ancien_telephone:phone,user_id:'victim'});
 assert.equal(res.status,200);assert.equal(m.updates[0].id,OWNER);
 assert.equal(m.updates[0].attrs.email,'p.2250100000000@proprietaires.maquispro.example');
 assert.equal(m.updates[0].attrs.password,undefined);
 assert.equal(m.rpcCalls[0].args.p_cible,OWNER);
 assert.equal((await setup({duplicate:true}).call({action:'telephone',telephone:'2250100000000',ancien_telephone:phone})).status,409);
});
test('Réinitialisation sécurisée sans changement de membre ou d’historique',async()=>{
 const m=setup();
 const p=await (await m.call({action:'mot_de_passe',user_id:'victim'})).json();
 assert.match(p.secret,/^Mp![a-f0-9]{32}$/);assert.equal(m.updates[0].id,OWNER);
 assert.equal(m.updates[0].attrs.password,p.secret);
 const g=await (await m.call({action:'code_gerant'})).json();assert.match(g.secret,/^.{4}-.{4}-.{4}$/);
 assert.equal(m.updates[1].id,MANAGER);assert.equal(m.updates[1].attrs.password,(await credentialsFromCode(g.secret)).password);
 assert.equal(m.rpcCalls[1].args.p_cible,MANAGER);
 for(const opts of [{manager:false},{foreignRole:true}]){
  const q=setup(opts);assert.ok((await q.call({action:'code_gerant'})).status>=400);assert.equal(q.updates.length,0);
 }
 const refused=setup({updateError:true});assert.equal((await refused.call({action:'mot_de_passe'})).status,409);assert.equal(refused.rpcCalls.length,0);
});
test('Suspension et réactivation n’effacent ni compte ni données',async()=>{
 const m=setup();
 assert.equal((await (await m.call({action:'suspendre'})).json()).statut,'suspendu');
 assert.equal((await (await m.call({action:'reactiver'})).json()).statut,'actif');
 assert.equal(m.updates.length,0);assert.equal(m.rpcCalls[0].args.p_acteur,'direction');
});
