import test from 'node:test';
import assert from 'node:assert/strict';
import { labelSaleSimulation } from '../web-supabase/src/label-sale-test.mjs';
const product=Object.freeze({nom:'Sanbittèr rouge',stock:8,prix_vente:1000,code_barres:null});
test('une étiquette sans code-barres : trois bouteilles, sans mutation',()=>{
  assert.deepEqual(labelSaleSimulation(product,3),{nom:'Sanbittèr rouge',quantite:3,total:3000,stockRestant:5});
  assert.equal(product.stock,8);
});
test('stock épuisé, quantité non entière ou invalide et produit absent refusés',()=>{
  for(const q of [0,-1,1.5,9,'',Infinity,101])assert.throws(()=>labelSaleSimulation(product,q));
  assert.throws(()=>labelSaleSimulation(null,1));
  assert.throws(()=>labelSaleSimulation({...product,actif:false},1));
});
test('une nouvelle simulation ne réduit jamais le stock réel',()=>{
  assert.equal(labelSaleSimulation(product,8).stockRestant,0);
  assert.equal(labelSaleSimulation(product,8).stockRestant,0);
  assert.equal(product.stock,8);
});