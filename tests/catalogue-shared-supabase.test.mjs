import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadPublishedCatalogue,cleanCatalogueQuery,catalogueProductTitle,httpsImage} from '../web-supabase/src/catalogue-search.mjs';
const seed=JSON.parse(readFileSync(new URL('../web-supabase/src/catalogue-ci-seed.json',import.meta.url)));
function mock(result){const calls=[];const builder={then(resolve,reject){return Promise.resolve(result).then(resolve,reject);}};for(const method of ['select','eq','ilike','order','range'])builder[method]=(...args)=>{calls.push([method,...args]);return builder;};return {calls,client:{from(table){calls.push(['from',table]);return builder;}}};}
test('seed distinguishes publishable formats from incomplete references without tenant stock',()=>{
 assert.equal(seed.length,70);assert.equal(new Set(seed.map(p=>p.reference)).size,70);
 assert.equal(seed.filter(p=>p.statut==='publie').length,27);
 for(const p of seed){assert.ok(p.source_url.startsWith('https://'));assert.equal('code_barres' in p,false);assert.equal('stock' in p,false);assert.equal('prix_vente' in p,false);if(p.statut==='publie'){assert.ok(p.volume_ml>0);assert.notEqual(p.conditionnement,'À confirmer');}}
});
test('shared catalogue is read-only, published-only and paginated with stable ordering',async()=>{
 const m=mock({data:[{id:'one'}],count:27,error:null});
 const result=await loadPublishedCatalogue(m.client,{query:'Bock',supplier:'SOLIBRA',page:1});
 assert.equal(result.total,27);assert.ok(m.calls.some(c=>c[0]==='eq'&&c[1]==='statut'&&c[2]==='publie'));
 assert.ok(m.calls.some(c=>c[0]==='eq'&&c[1]==='fournisseur'&&c[2]==='SOLIBRA'));
 assert.deepEqual(m.calls.find(c=>c[0]==='range'),['range',24,47]);
 assert.ok(!m.calls.some(c=>['insert','update','rpc'].includes(c[0])));
});
test('errors are surfaced and filter input does not create PostgREST OR expressions',async()=>{
 const m=mock({error:new Error('Réseau')});await assert.rejects(()=>loadPublishedCatalogue(m.client),/Réseau/);
 assert.equal(cleanCatalogueQuery('  Bo%_ck\\  '),'Bo ck');
 const q=mock({data:[],count:0});await loadPublishedCatalogue(q.client,{query:'x),statut.eq.en_attente',supplier:'invalide',page:-1});
 assert.ok(q.calls.every(c=>c[0]!=='or'));assert.deepEqual(q.calls.find(c=>c[0]==='range'),['range',0,23]);
});
test('display keeps packaging separate and unsafe image schemes are rejected',()=>{
 assert.notEqual(catalogueProductTitle({nom:'Bock',volume_ml:500,conditionnement:'Canette'}),catalogueProductTitle({nom:'Bock',volume_ml:500,conditionnement:'Bouteille verre'}));
 assert.equal(httpsImage('javascript:alert(1)'),null);assert.equal(httpsImage('https://example.com/photo.png'),'https://example.com/photo.png');
});

test('search distinguishes 33 cl, 50 cl and can packaging',async()=>{
 const m=mock({data:[],count:0});await loadPublishedCatalogue(m.client,{query:'Bock canette 50 cl'});
 assert.ok(m.calls.some(c=>c[0]==='eq'&&c[1]==='volume_ml'&&c[2]===500));
 assert.ok(m.calls.some(c=>c[0]==='ilike'&&c[1]==='conditionnement'&&c[2]==='%canette%'));
 assert.ok(m.calls.some(c=>c[0]==='ilike'&&c[1]==='nom'&&c[2]==='%Bock%'));
});
