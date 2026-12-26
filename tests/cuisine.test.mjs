import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mergeCuisineSummary,cuisineSalePreview,mergeCuisineHistory} from '../web-supabase/src/cuisine.mjs';
test('partage de la caisse existante, sans doubler les recettes',()=>{
 const result=mergeCuisineSummary({nombreVentes:3,recettes:2000,beneficeBrut:500,beneficeNetEstime:300,caisse:5000,mobileNonVerifie:1000,stock:23},{stats:{nombreVentes:2,recettes:3000,beneficeBrut:1200,pertes:100}});
 assert.deepEqual(result,{nombreVentes:5,recettes:5000,beneficeBrut:1700,beneficeNetEstime:1400,pertesCuisine:100,caisse:5000,mobileNonVerifie:1000,stock:23});
});
test('sans cuisine, les indicateurs boissons restent inchangés',()=>{
 const old={nombreVentes:2,recettes:500,beneficeBrut:100,beneficeNetEstime:50,caisse:500};
 assert.deepEqual(mergeCuisineSummary(old),old);
});
test('simulation de portions : quantités et stock',()=>{
 const plat={prix:2500,disponible:3};
 assert.equal(cuisineSalePreview(plat,2),5000);
 assert.throws(()=>cuisineSalePreview(plat,4),/Stock insuffisant/);
 assert.throws(()=>cuisineSalePreview(plat,1.5),/valide/);
 assert.throws(()=>cuisineSalePreview(plat,0),/valide/);
 assert.equal(plat.disponible,3);
});
test('historique mixte : les boissons restent visibles',()=>{
 const b={nom_boisson:'Boisson',prix_vente:500,cree_le:'2026-12-26T10:00Z'};
 const c={nom_boisson:'Poisson',portions:2,prix_vente:5000,cree_le:'2026-12-26T11:00Z'};
 const history=mergeCuisineHistory([b],[c]);
 assert.equal(history[0].nom_boisson,'Poisson × 2 (Cuisine)');
 assert.deepEqual(history[1],b);
});
test('interface isolée avec configuration et vente',()=>{
 const html=readFileSync(new URL('../web-supabase/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../web-supabase/src/main.js',import.meta.url),'utf8');
 assert.match(html,/data-page="cuisine"[^>]*hidden/);
 for(const id of ['cuisineConfig','cuisineSale','cuisineIngredient','cuisineAchat','cuisinePlat','cuisinePerte','cuisineInventory'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(js,/client\.rpc\('mp_cuisine'/);
 assert.match(js,/mergeCuisineSummary/);
});
