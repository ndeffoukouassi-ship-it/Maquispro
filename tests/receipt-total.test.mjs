import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseReceiptTotal} from '../web-supabase/src/receipt-total.mjs';
test('montant final FCFA, espace, point, virgule et décimales zéro',()=>{
 for(const [text,expected] of [
  ['ARTICLE 3000\nNET À PAYER : 12 500 F CFA\nESPECES 20000',12500],
  ['TOTAL TTC 12.500,00 FCFA',12500],
  ['TOTAL TTC\n8 000 XOF',8000],
  ['TOTAL: 9500',9500],
  ['TOTAL 5000F',5000],
  ['MONTANT TOTAL: 5000',5000],
  ['TOTAL GENERAL 1,000',1000],
  ['TOTAL HT 7000\nTVA 1260\nTOTAL TTC 8260\nRENDU 1740',8260],
  ['TOTAL 5000\nNET A PAYER 4500',4500],
  ['TOTAL 9500,00',9500]
 ])assert.equal(parseReceiptTotal(text),expected,text);
});
test('absence, plusieurs totaux incompatibles ou total illisible : pas de suggestion',()=>{
 for(const text of [
  'Poulet 5000\nESPECES 10000',
  'SOUS TOTAL 9000\nTOTAL HT 9000\nTVA 1620',
  'TOTAL TTC 9999\nNET A PAYER 10000',
  'TOTAL 12,50',
  'TOTAL TTC 0',
  'TOTAL 1000000001',
  'TOTAL 5000 6000',
  'TOTAL\nTVA 500'
 ])assert.equal(parseReceiptTotal(text),null,text);
});
test('écran avec photo facultative, validation explicite et historique privé',()=>{
 const html=readFileSync(new URL('../web-supabase/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../web-supabase/src/expenses.mjs',import.meta.url),'utf8');
 assert.match(html,/id="expenseReceiptFile"[^>]+capture="environment"/);
 assert.match(html,/id="expenseSave" type="submit"/);
 assert.match(html,/id="expenseHistory"/);
 assert.match(js,/mp_enregistrer_depense/);
 assert.match(js,/\.download\(d\.recu_path\)/);
 assert.doesNotMatch(js,/getPublicUrl|createSignedUrl/);
});
