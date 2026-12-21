import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {filterCatalogue,validateSelection,productLabel} from '../web/shared-catalogue.mjs';
const data=JSON.parse(readFileSync(new URL('../web/catalogue.json',import.meta.url)));
test('catalogue keeps stable unique identifiers and no invented barcodes or local balances',()=>{
 const all=[...data.products,...data.candidates];
 assert.equal(new Set(all.map(p=>p.id)).size,all.length);
 for(const p of all){assert.equal(p.barcode,null);assert.equal(p.enabled_for_sale,false);assert.ok(p.source_url.startsWith('https://'));assert.equal('stock' in p,false);assert.equal('sell' in p,false);}
});
test('search works across supplier, accents, category and format',()=>{
 assert.ok(filterCatalogue(data.products,'heineken 50 canette','Brassivoire').length===1);
 assert.ok(filterCatalogue(data.products,'biere','SOLIBRA').length>0);
 assert.equal(filterCatalogue(data.products,'heineken','','').length,4);
 assert.equal(filterCatalogue(data.products,'heineken','SOLIBRA').length,0);
});
test('selection is read-only, rejects unknown IDs and duplicates, keeps variants separate',()=>{
 const heineken=filterCatalogue(data.products,'heineken 50 canette')[0];
 const state=[{id:'existing',name:'Boisson locale',stock:7,sell:1000}];
 const snapshot=JSON.stringify(state);
 assert.equal(validateSelection(data.products,heineken.id,state),heineken);
 assert.equal(JSON.stringify(state),snapshot);
 assert.throws(()=>validateSelection(data.products,'unknown',state));
 assert.throws(()=>validateSelection(data.products,heineken.id,[{catalogueId:heineken.id}]));
 assert.throws(()=>validateSelection(data.products,heineken.id,[{name:productLabel(heineken)}]));
 assert.throws(()=>validateSelection(data.candidates,data.candidates.find(p=>!p.volume_ml).id,[]));
 const bock=filterCatalogue(data.products,'bock');assert.ok(bock.length>1);
 assert.notEqual(productLabel(bock[0]),productLabel(bock[1]));
});
test('offline cache includes both catalogue and loader',()=>{
 const sw=readFileSync(new URL('../web/sw.js',import.meta.url),'utf8');
 assert.ok(sw.includes('./catalogue.json'));assert.ok(sw.includes('./shared-catalogue.mjs'));
});
