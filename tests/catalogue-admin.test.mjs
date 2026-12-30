import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogueAdminPayload} from '../web-supabase/src/catalogue-admin.mjs';
const base={nom:'Bock',marque:'Bock',categorie:'biere',volume:'500',conditionnement:'Canette',statut:'publie',achat:'550',vente:'650'};
test('admin prices are reference fields, never tenant prices or stock',()=>{
 const p=catalogueAdminPayload(base);assert.equal(p.prix_achat_reference,550);assert.equal(p.prix_vente_reference,650);assert.equal(p.volume_ml,500);
 for(const key of ['stock','prix_achat','prix_vente','maquis_id','cree_par','id','seed_reference'])assert.equal(key in p,false);
 assert.equal(p.code_barres,null);
});
test('reject invalid prices, unsafe photos, EANs and incomplete publications',()=>{
 for(const edit of [{achat:'-1'},{vente:'0'},{vente:'1.5'},{achat:'Infinity'},{vente:'1000000001'},{photo:'javascript:alert(1)'},{code_barres:'inventé'},{volume:'0'},{conditionnement:'À confirmer'},{nom:''}])assert.throws(()=>catalogueAdminPayload({...base,...edit}));
});
test('blank suggested prices remain unknown and drafts can be completed later',()=>{
 const p=catalogueAdminPayload({...base,achat:'',vente:'',volume:'0',conditionnement:'',statut:'en_attente'});
 assert.equal(p.prix_achat_reference,null);assert.equal(p.prix_vente_reference,null);assert.equal(p.statut,'en_attente');
 assert.equal(catalogueAdminPayload({...base,achat:'0'}).prix_achat_reference,0);
});
import {publication} from '../web-supabase/src/catalogue-admin.mjs';
test('publication directe sans écraser les données de référence',()=>{
 const p=publication({...base,statut:'en_attente',code_barres:'4006381333931',fournisseur:'Fabricant'});
 assert.equal(p.statut,'publie');
 assert.equal(p.code_barres,'4006381333931');
 assert.equal(p.fournisseur,'Fabricant');
 for(const k of ['prix_achat_reference','prix_vente_reference','photo_url','source_url','marque'])assert.equal(k in p,false);
});
