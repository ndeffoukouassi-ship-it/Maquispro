-- Transaction intégralement annulée : aucun produit de test conservé.
begin;
select set_config('mp.test_admin_uid',(select user_id::text from public.mp_igc_admins order by user_id limit 1),true);
create temporary table catalogue_prix_before as select
 (select md5(coalesce(string_agg(to_jsonb(b)::text,'' order by to_jsonb(b)::text),'')) from public.mp_boissons b) stock_hash,
 (select count(*) from public.mp_ventes) ventes;
select set_config('request.jwt.claim.sub',current_setting('mp.test_admin_uid'),true);
set local role authenticated;
do $$ declare v_id uuid; begin
 if not public.mp_est_admin_igc() then raise exception 'Administrateur de test absent';end if;
 insert into public.mp_catalogue_produits(nom,marque,categorie,volume_ml,conditionnement,source_donnees,seed_reference,statut,cree_par,maquis_id,prix_achat_reference,prix_vente_reference)
 values('TEST-BOISSON-ADMIN','TEST','sodas_jus',250,'Canette','autre','ADMIN-TEST-'||gen_random_uuid()::text,'publie',auth.uid(),null,300,500) returning id into v_id;
 update public.mp_catalogue_produits set prix_achat_reference=350,prix_vente_reference=600 where id=v_id;
 if not exists(select 1 from public.mp_catalogue_produits where id=v_id and prix_achat_reference=350 and prix_vente_reference=600) then raise exception 'Prix non sauvegardés';end if;
 perform set_config('mp.test_product_id',v_id::text,true);
end $$;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
do $$ declare n integer; begin
 if public.mp_est_admin_igc() then raise exception 'Utilisateur de test non-administrateur attendu';end if;
 update public.mp_catalogue_produits set prix_vente_reference=1 where id=current_setting('mp.test_product_id')::uuid;
 get diagnostics n = row_count;
 if n<>0 then raise exception 'Modification non-administrateur autorisée';end if;
 begin
 insert into public.mp_catalogue_produits(nom,categorie,source_donnees,seed_reference,cree_par)
 values('TEST-INTERDIT','autres','autre','ADMIN-TEST-'||gen_random_uuid()::text,auth.uid());
 raise exception 'Création centrale non-administrateur autorisée';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if (select stock_hash from catalogue_prix_before) is distinct from
 (select md5(coalesce(string_agg(to_jsonb(b)::text,'' order by to_jsonb(b)::text),'')) from public.mp_boissons b)
 then raise exception 'Les prix ou stocks des maquis ont changé';end if;
 if (select ventes from catalogue_prix_before)<>(select count(*) from public.mp_ventes) then raise exception 'Une vente a été créée';end if;
end $$;
rollback;
