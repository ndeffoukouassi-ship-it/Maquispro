import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../web-supabase/'+path,import.meta.url),'utf8');
const html=read('index.html'),js=read('src/main.js');
test('Profils et direction : une seule rubrique ouverte',()=>{
 const items=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>['#'+id,{hidden:true,reset(){},scrollIntoView(){},after(){},setAttribute(){}}]));
 const $=id=>items.get(id);
 const buttons=attr=>[...html.matchAll(new RegExp('data-'+attr+'="([^"]+)"','g'))].map(([,value])=>({dataset:{[attr]:value},setAttribute(){}}));
 const sections=buttons('section'),profiles=buttons('access');
 assert.equal(sections.length,5);assert.equal(profiles.length,4);
 const $$=selector=>selector==='[data-section]'?sections:profiles;
 const source=js.slice(js.indexOf('function closeDirection()'),js.indexOf("  for(const b of $$('[data-go]')"));
 new Function('$','$$','state','showPage','renderAdminClients','directionAccess','let codeLoginRole; let newCommercialCode;'+source+'}\nbind();')($,$$,{admin:true},()=>{},()=>{},{reset(){}});
 for(const b of profiles){
  b.onclick();
  for(const id of ['ownerAccess','emailAccess','serverCodeLoginForm'])assert.equal($('#'+id).hidden,id!==b.dataset.access);
 }
 assert.match(html,/data-code-role="commercial"/);
 assert.match(html,/name="tel"[^>]+required/);
 assert.match(html,/id="legacyCommercialAccess"/);
 const ids=['staff','page-catalogue','clients','finances','tarifs'];
 for(const b of sections){
  b.onclick();
  const key=b.dataset.section;
  assert.deepEqual(ids.filter(id=>!$('#'+id).hidden),[{validation:'clients',catalogue:'page-catalogue'}[key]||key]);
 }
 $('#closeSection').onclick();
 assert.ok(ids.every(id=>$('#'+id).hidden));
 assert.doesNotMatch(html,/10 000 F|name="installation"/);
});
