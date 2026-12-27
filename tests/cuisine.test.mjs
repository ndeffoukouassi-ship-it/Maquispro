import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mergeCuisineSummary,cuisineSalePreview,mergeCuisineHistory} from '../web-supabase/src/cuisine.mjs';
import {cuisineProducts,matchCuisineProduct,cuisineProductAction} from '../web-supabase/src/cuisine-products.mjs';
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
test('neuf photos légères et distinctes avec leurs intitulés et unités',()=>{
 assert.deepEqual(cuisineProducts.map(p=>p.key),['poulet','attieke','frites','alloco','poisson','porc','salade','brochettes','gesiers']);
 assert.deepEqual(cuisineProducts.map(p=>p.unit),['piece','kg','portion','portion','piece','kg','portion','piece','kg']);
 const css=readFileSync(new URL('../web-supabase/src/style.css',import.meta.url),'utf8');
 const html=readFileSync(new URL('../web-supabase/index.html',import.meta.url),'utf8');
 assert.match(html,/id="cuisineProducts"/);
 for(const p of cuisineProducts)assert.match(css,new RegExp('cuisine-photo-'+p.key+'\\{background-position:'));
 const asset=readFileSync(new URL('../web-supabase/public/cuisine/ingredients.webp',import.meta.url));
 assert.equal(asset.toString('ascii',8,12),'WEBP');
 assert.ok(asset.length<150000);
 const extra=readFileSync(new URL('../web-supabase/public/cuisine/ingredients-complement.webp',import.meta.url));
 assert.equal(extra.toString('ascii',8,12),'WEBP');
 assert.ok(extra.length<150000);
});
test('reconnaissance des noms locaux, sans confondre une recette et un ingrédient',()=>{
 for(const [name,key] of [['ATTIEKE','attieke'],['Aloco','alloco'],['Frite de pomme de terre','frites'],['Un morceau de porc frais','porc'],['Poulet entier','poulet'],['  Poisson frais  ','poisson'],['Salade verte','salade'],['Brochette','brochettes'],['Brochettes de bœuf','brochettes'],['Gésier de poulet','gesiers'],['Zisié','gesiers'],['ZIZIE','gesiers']])assert.equal(matchCuisineProduct(name)?.key,key);
 assert.equal(matchCuisineProduct('Poisson braisé + alloco'),null);
 assert.equal(matchCuisineProduct('Huile'),null);
});
test('les raccourcis respectent les droits et les références existantes',()=>{
 const chicken={id:'1',nom:'Poulet entier',unite:'kg',stock:9};
 const another={id:'2',nom:'Poulet frais',unite:'piece',stock:2};
 assert.equal(cuisineProductAction('poulet',[],true).kind,'create');
 assert.equal(cuisineProductAction('poulet',[],false).kind,'unavailable');
 assert.deepEqual(cuisineProductAction('poulet',[chicken],false).ingredient,chicken);
 assert.equal(cuisineProductAction('poulet',[chicken,another],true).kind,'choose');
 assert.equal(cuisineProductAction('inconnu',[chicken],true).kind,'unavailable');
 assert.equal(chicken.stock,9);
 assert.equal(chicken.unite,'kg');
});

test('les nouveaux produits suivent le même parcours sans créer de stock automatiquement',()=>{
 for(const [key,name] of [['salade','Laitue'],['brochettes','Brochette'],['gesiers','Zisié']]){
  const entry={id:key,nom:name,stock:5,unite:'piece'};
  assert.equal(cuisineProductAction(key,[],true).kind,'create');
  assert.equal(cuisineProductAction(key,[],false).kind,'unavailable');
  assert.deepEqual(cuisineProductAction(key,[entry],false).ingredient,entry);
  assert.equal(entry.stock,5);
 }
});
