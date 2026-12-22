alter table public.mp_igc_admins add column fonction text not null default 'administrateur' check(fonction in ('administrateur','superviseur_national'));
create table public.mp_commerciaux(user_id uuid primary key references auth.users on delete cascade, nom text not null, actif boolean not null default true, cree_le timestamptz default now());
create table public.mp_reglements(reference text primary key check(length(trim(reference)) between 3 and 100), maquis_id uuid not null references public.mp_maquis, montant integer not null, installation boolean not null, mois integer not null, valide_par uuid not null, valide_le timestamptz default now());
create unique index mp_installation_unique on public.mp_reglements(maquis_id) where installation;
alter table public.mp_commerciaux enable row level security;
alter table public.mp_reglements enable row level security;
revoke all on public.mp_reglements,public.mp_commerciaux from public,anon,authenticated;
grant select on public.mp_reglements,public.mp_commerciaux to authenticated;
grant all on public.mp_commerciaux to service_role;
create policy lecture_commerciaux on public.mp_commerciaux for select to authenticated using(public.mp_est_admin_igc() or user_id=auth.uid());
create policy lecture_reglements on public.mp_reglements for select to authenticated using(public.mp_est_admin_igc());
create function public.mp_direction() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.mp_est_admin_igc() then raise exception 'Accès refusé'; end if;
 return jsonb_build_object('fonction',(select fonction from public.mp_igc_admins where user_id=auth.uid()),
 'effectif',(select count(*) from public.mp_commerciaux where actif),
 'total',(select coalesce(sum(montant),0) from public.mp_reglements),
 'nombre',(select count(*) from public.mp_reglements));
end $$;
create function public.mp_valider_reglement(p_maquis uuid,p_duree_mois integer,p_reference text,p_installation boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare prix int;
begin
 if not public.mp_est_admin_igc() then raise exception 'Accès refusé'; end if;
 select (case when p_duree_mois=1 then mensualite_fcfa else annuel_fcfa end)+(case when p_installation then installation_fcfa else 0 end) into strict prix from public.mp_maquis where id=p_maquis for update;
 insert into public.mp_reglements(reference,maquis_id,montant,installation,mois,valide_par) values(upper(trim(p_reference)),p_maquis,prix,p_installation,p_duree_mois,auth.uid());
 return public.mp_activer_maquis(p_maquis,p_duree_mois);
end $$;
revoke all on function public.mp_direction(),public.mp_valider_reglement(uuid,integer,text,boolean) from public,anon;
grant execute on function public.mp_direction(),public.mp_valider_reglement(uuid,integer,text,boolean) to authenticated;
create function public.mp_dossier_terrain(actor uuid,owner_id uuid,manager_id uuid,etablissement text,ville text,tel text) returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 if not exists(select from public.mp_igc_admins where user_id=actor) and not exists(select from public.mp_commerciaux where user_id=actor and actif) then raise exception 'Accès refusé'; end if;
 insert into public.mp_maquis(nom,ville,telephone,proprietaire_uid) values(etablissement,ville,tel,owner_id) returning id into mid;
 insert into public.mp_membres(maquis_id,user_id,role) values(mid,owner_id,'proprietaire'),(mid,manager_id,'gerant');
 return mid;
end $$;
revoke all on function public.mp_dossier_terrain(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.mp_dossier_terrain(uuid,uuid,uuid,text,text,text) to service_role;
