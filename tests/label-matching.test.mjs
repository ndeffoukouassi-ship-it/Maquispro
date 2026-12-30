import test from 'node:test';
import assert from 'node:assert/strict';
import {matchLabelText} from '../web-supabase/src/label-matching.mjs';
const p=[{id:'s',nom:'Sanbittèr rouge'},{id:'p',nom:'Préssea'},{id:'v50',nom:'Valpierre 50 cl'},{id:'v100',nom:'Valpierre 100 cl'}];
test('lecture exacte avec ou sans accents',()=>{
 assert.equal(matchLabelText('SANBITTER ROUGE',95,p).id,'s');
 assert.equal(matchLabelText('PRÉSSEA',92,p).id,'p');
});
test('marque isolée unique : proposition, jamais une vente',()=>{
 assert.equal(matchLabelText('SANBITTER',90,p).id,'s');
});
test('contenances distinctes et non devinées',()=>{
 assert.equal(matchLabelText('VALPIERRE 50CL',90,p).id,'v50');
 assert.equal(matchLabelText('VALPIERRE 100 CL',90,p).id,'v100');
 assert.equal(matchLabelText('VALPIERRE',90,p).kind,'ambiguous');
 assert.equal(matchLabelText('VALPIERRE 75CL',90,p).kind,'ambiguous');
 assert.equal(matchLabelText('VALPIERRE 75CL',90,[p[2]]).kind,'uncertain');
});
test('photo incertaine, catalogue ambigu ou absent : pas de sélection',()=>{
 assert.equal(matchLabelText('SANBITTER',20,p).kind,'uncertain');
 assert.equal(matchLabelText('INCONNU',95,p).kind,'none');
 assert.equal(matchLabelText('SANBITTER',95,[...p,{id:'s2',nom:'Sanbittèr blanc'}]).kind,'ambiguous');
 assert.equal(matchLabelText('PRESSEA',95,[{...p[1],actif:false}]).kind,'none');
});

test('marques courtes et noms composés',()=>{
 const drinks=[{id:'c',nom:'Coca-Cola'},{id:'b',nom:'Bock'}];
 assert.equal(matchLabelText('COCA COLA',93,drinks).id,'c');
 assert.equal(matchLabelText('BOCK',88,drinks).id,'b');
});
