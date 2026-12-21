revoke execute on function public.mp_creer_maquis(text,text,text,text), public.mp_preinscrire_maquis(text,text,text,text) from public,anon,authenticated;
create or replace function public.mp_dossier_terrain(actor uuid,owner_id uuid,manager_id uuid,etablissement text,ville text,tel text) returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 if exists(select from public.mp_igc_admins where user_id=actor) or not exists(select from public.mp_commerciaux where user_id=actor and actif) then raise exception 'Accès refusé'; end if;
 insert into public.mp_maquis(nom,ville,telephone,proprietaire_uid) values(etablissement,ville,tel,owner_id) returning id into mid;
 insert into public.mp_membres(maquis_id,user_id,role) values(mid,owner_id,'proprietaire'),(mid,manager_id,'gerant');
 return mid;
end $$;
revoke all on function public.mp_dossier_terrain(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.mp_dossier_terrain(uuid,uuid,uuid,text,text,text) to service_role;
