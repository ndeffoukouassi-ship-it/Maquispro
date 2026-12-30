begin;
do $$
declare c uuid:=gen_random_uuid();o uuid:=gen_random_uuid();g uuid:=gen_random_uuid();m uuid;b uuid;ref uuid;
begin
 insert into auth.users(id) values(c),(o),(g);
 insert into public.mp_commerciaux(user_id,nom) values(c,'TEST');
 m:=public.mp_dossier_terrain(c,o,g,'TEST','TEST','2250000000000');
 update public.mp_maquis set statut='actif',expire_le=now()+interval '1 day' where id=m;
 perform set_config('request.jwt.claim.sub',o::text,true);
 b:=public.mp_ajouter_boisson(m,'TEST',300,500,null);
 perform public.mp_modifier_boisson(m,b,'TEST',null,350,600,2,'test');
 perform set_config('request.jwt.claim.sub',g::text,true);
 begin perform public.mp_modifier_boisson(m,b,'TEST',null,350,700,2,'test');raise exception 'vente';exception when insufficient_privilege then null;end;
 begin perform public.mp_modifier_boisson(m,b,'TEST',null,200,600,2,'test');raise exception 'achat';exception when insufficient_privilege then null;end;
 begin perform public.mp_approvisionner(m,b,1,351);raise exception 'coût';exception when insufficient_privilege then null;end;
 begin perform public.mp_ajouter_boisson(m,'AUTRE',500,600,null);raise exception 'ajout';exception when insufficient_privilege then null;end;
 select id into strict ref from public.mp_catalogue_produits where statut='publie' limit 1;
 begin perform public.mp_ajouter_boisson_catalogue(m,ref,500,600);raise exception 'catalogue';exception when insufficient_privilege then null;end;
 perform public.mp_modifier_boisson(m,b,'TEST',null,350,600,3,'test');
 perform public.mp_approvisionner(m,b,4,350);
 if not exists(select from public.mp_boissons where id=b and prix_achat=350 and prix_vente=600 and stock=7) then raise exception 'stock';end if;
 perform set_config('request.jwt.claim.sub',o::text,true);
 perform public.mp_ajouter_boisson_catalogue(m,ref,500,600);
end $$;
rollback;
