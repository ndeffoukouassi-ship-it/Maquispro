\set ON_ERROR_STOP on
-- Exécuté uniquement par la CI PostgreSQL, avec données fictives. Tout est annulé.
begin;
insert into public.mp_maquis(id,nom,proprietaire_uid,statut,expire_le) values
('90000000-0000-4000-8000-000000000001','Cuisine test','22222222-2222-4222-8222-222222222222','actif',now()+interval '1 month'),
('90000000-0000-4000-8000-000000000002','Autre maquis test','44444444-4444-4444-8444-444444444444','actif',now()+interval '1 month');
insert into public.mp_membres(maquis_id,user_id,role) values
('90000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','proprietaire'),
('90000000-0000-4000-8000-000000000001','33333333-3333-4333-8333-333333333333','serveur'),
('90000000-0000-4000-8000-000000000002','44444444-4444-4444-8444-444444444444','proprietaire');
insert into public.mp_boissons(maquis_id,nom,code_barres,prix_achat,prix_vente,stock) values
('90000000-0000-4000-8000-000000000001','Boisson test','1234567890123',300,500,10);
update public.mp_parametres_igc set ventes_actives=false where cle='global';
create function pg_temp.refus(t uuid,a text,d jsonb,attendu text)
returns boolean language plpgsql as $$
begin
 perform public.mp_cuisine(t,a,d);
 return false;
exception when others then return position(attendu in SQLERRM)>0;
end $$;
create function pg_temp.refus_boisson(t uuid)
returns boolean language plpgsql as $$
begin
 perform public.mp_scanner_vente(t,'1234567890123','91000000-0000-4000-8000-000000000003','especes');
 return false;
exception when others then return position('restauration uniquement' in SQLERRM)>0;
end $$;
create function pg_temp.refus_direct()
returns boolean language plpgsql as $$
begin
 perform * from mp_cuisine_private.ingredients;
 return false;
exception when insufficient_privilege then return true;
end $$;
set role authenticated;
set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
\set tenant '90000000-0000-4000-8000-000000000001'
\set other '90000000-0000-4000-8000-000000000002'
select public.test_assert(public.mp_cuisine(:'tenant','lire')->>'mode'='boissons','Cuisine désactivée par défaut');
select public.test_assert(pg_temp.refus(:'tenant','ingredient','{"nom":"Poulet","unite":"piece","seuil":2}','non activée'),'Refus sans activation');
select public.mp_cuisine(:'tenant','configurer','{"mode":"mixte"}');
select (public.mp_cuisine(:'tenant','ingredient','{"nom":"Poulet","unite":"piece","seuil":2}') ->> 'id') as poulet \gset
select (public.mp_cuisine(:'tenant','ingredient','{"nom":"Attiéké","unite":"kg","seuil":1}') ->> 'id') as attieke \gset
select public.mp_cuisine(:'tenant','achat',jsonb_build_object('id',:'poulet','quantite',10,'cout',1000));
select public.mp_cuisine(:'tenant','achat',jsonb_build_object('id',:'attieke','quantite',4,'cout',400));
select public.mp_cuisine(:'tenant','achat',jsonb_build_object('id',:'attieke','quantite',4,'cout',600));
select public.test_assert(pg_temp.refus(:'tenant','achat',jsonb_build_object('id',:'poulet','quantite',0.5,'cout',1000),'entier'),'Pièces entières');
select (public.mp_cuisine(:'tenant','plat',jsonb_build_object('nom','Poulet + attiéké','prix',2500,'recette',jsonb_build_object(:'poulet',1,:'attieke',0.25)))->>'id') as plat \gset
select public.test_assert(pg_temp.refus(:'tenant','vendre',jsonb_build_object('id',:'plat','portions',2,'prix',2500,'operation','91000000-0000-4000-8000-000000000001','paiement','especes'),'non activées'),'Verrou global');
select public.test_assert(pg_temp.refus(:'other','lire','{}','Accès interdit'),'Autre maquis isolé');
select public.test_assert(pg_temp.refus_direct(),'Pas de lecture directe du stock');
reset role;
update public.mp_parametres_igc set ventes_actives=true where cle='global';
set role authenticated;
set request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
select public.test_assert(jsonb_array_length(public.mp_cuisine(:'tenant','lire')->'ingredients')=0,'Coûts cachés au serveur');
select public.test_assert(pg_temp.refus(:'tenant','configurer','{"mode":"restauration"}','propriétaire'),'Configuration propriétaire uniquement');
select public.test_assert(pg_temp.refus(:'tenant','achat',jsonb_build_object('id',:'poulet','quantite',1,'cout',1),'responsables'),'Serveur ne modifie pas stock');
select public.test_assert(pg_temp.refus(:'tenant','vendre',jsonb_build_object('id',:'plat','portions',2,'prix',1,'operation','91000000-0000-4000-8000-000000000001','paiement','especes'),'prix a changé'),'Prix serveur imposé');
select public.mp_cuisine(:'tenant','vendre',jsonb_build_object('id',:'plat','portions',2,'prix',2500,'operation','91000000-0000-4000-8000-000000000001','paiement','especes')) as receipt \gset
select public.test_assert((:'receipt'::jsonb->>'total')::int=5000,'Total vente');
select public.test_assert((public.mp_cuisine(:'tenant','vendre',jsonb_build_object('id',:'plat','portions',2,'prix',2500,'operation','91000000-0000-4000-8000-000000000001','paiement','especes'))->>'duplicata')::boolean,'Réessai sans double débit');
select public.test_assert(pg_temp.refus(:'tenant','vendre',jsonb_build_object('id',:'plat','portions',100,'prix',2500,'operation','91000000-0000-4000-8000-000000000002','paiement','wave'),'Stock insuffisant'),'Rupture de stock');
select public.mp_scanner_vente(:'tenant','1234567890123','91000000-0000-4000-8000-000000000002','wave');
select public.test_assert((public.mp_cuisine(:'tenant','lire')->'stats'->>'beneficeBrut')::int=0,'Marge non divulguée');
set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
select public.mp_cuisine(:'tenant','perte',jsonb_build_object('id',:'poulet','quantite',1,'motif','Produit avarié'));
select public.mp_cuisine(:'tenant','inventaire',jsonb_build_object('periode','jour','comptages',jsonb_build_object(:'poulet',6)));
select public.test_assert((public.mp_cuisine(:'tenant','lire')->'stats'->>'beneficeBrut')::int=2750,'Marge cuisine au coût moyen');
select public.test_assert((public.mp_cuisine(:'tenant','lire')->'stats'->>'pertes')::int=1000,'Coût des pertes tracé');
select public.mp_cuisine(:'tenant','configurer','{"mode":"restauration"}');
select public.test_assert(pg_temp.refus_boisson(:'tenant'),'Mode cuisine seule bloque la vente de boissons');
reset role;
select public.test_assert((select stock=7 from mp_cuisine_private.ingredients where id=:'poulet'),'Stock poulet : 10-2-1');
select public.test_assert((select stock=7.5 and cout=500 from mp_cuisine_private.ingredients where id=:'attieke'),'Attiéké 8-0,5 kg, coût moyen 500');
select public.test_assert((select recettes_declarees=5500 and especes_declarees=5000 and mobile_non_verifie=500 from public.mp_caisse where maquis_id=:'tenant'),'Caisse centrale : 5000 cuisine + 500 boissons');
select public.test_assert((select stock=9 from public.mp_boissons where maquis_id=:'tenant'),'Stock boissons indépendant');
select public.test_assert((select count(*)=1 from mp_cuisine_private.ventes where maquis_id=:'tenant'),'Une seule vente cuisine');
update public.mp_caisse set statut='cloturee' where maquis_id=:'tenant';
set role authenticated;
set request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
select public.test_assert(pg_temp.refus(:'tenant','vendre',jsonb_build_object('id',:'plat','portions',1,'prix',2500,'operation','91000000-0000-4000-8000-000000000004','paiement','especes'),'Caisse clôturée'),'Caisse fermée atomique');
reset role;
select public.test_assert((select stock=7 from mp_cuisine_private.ingredients where id=:'poulet'),'Caisse fermée : aucun débit');
rollback;
