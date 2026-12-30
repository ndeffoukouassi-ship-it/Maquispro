-- Administration des accès : aucune suppression de maquis ni de comptes.
alter table public.mp_maquis add column statut_avant_suspension text
 check (statut_avant_suspension in ('en_attente','actif','expire'));

create table mp_interne.journal_acces (
 id bigint generated always as identity primary key,
 acteur uuid not null,
 maquis_id uuid not null,
 cible uuid,
 action text not null check(action in ('telephone','mot_de_passe','code_gerant','suspendre','reactiver')),
 cree_le timestamptz not null default now()
);
alter table mp_interne.journal_acces enable row level security;
revoke all on mp_interne.journal_acces from public,anon,authenticated;

-- Le statut suspendu empêche aussi la lecture des données privées.
-- Pour une session Auth réelle, vérifier que sa session n'a pas été révoquée.
create or replace function public.mp_role(p_maquis uuid)
 returns text language sql stable security definer set search_path='' as $$
 select m.role from public.mp_membres m join public.mp_maquis q on q.id=m.maquis_id
 where m.maquis_id=p_maquis and m.user_id=auth.uid() and m.actif=true
 and q.statut<>'suspendu'
 and (auth.jwt()->>'session_id' is null or exists(
   select 1 from auth.sessions s where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
 )) limit 1;
$$;
revoke execute on function public.mp_role(uuid) from public,anon;
grant execute on function public.mp_role(uuid) to authenticated,service_role;

-- Synchroniser l'identifiant téléphonique issu de l'API Auth dans la même
-- transaction que le changement d'adresse interne. Le UUID est inchangé.
create function mp_interne.sync_telephone_proprietaire()
 returns trigger language plpgsql security definer set search_path='' as $$
declare v_tel text;
begin
 if old.email is distinct from new.email and old.email ~ '^p[.]225[0-9]{10}@proprietaires[.]maquispro[.]example$'
 and exists(select 1 from public.mp_maquis m where m.proprietaire_uid=new.id) then
   if new.email is null or new.email !~ '^p[.]225[0-9]{10}@proprietaires[.]maquispro[.]example$' then
     raise exception 'Identifiant propriétaire invalide';
   end if;
   v_tel:=substring(new.email from 3 for 13);
   update public.mp_maquis set telephone=v_tel where proprietaire_uid=new.id;
 end if;
 return new;
end;
$$;
revoke all on function mp_interne.sync_telephone_proprietaire() from public,anon,authenticated;
create trigger mp_sync_telephone_proprietaire after update of email on auth.users
 for each row execute function mp_interne.sync_telephone_proprietaire();

-- RPC réservés à l'Edge Function (service_role) : une seconde vérification
-- du rôle de direction est effectuée avant chaque écriture.
create function public.mp_direction_acces_statut(p_acteur uuid,p_maquis uuid,p_action text)
 returns text language plpgsql security invoker set search_path='' as $$
declare m public.mp_maquis%rowtype; v_statut text;
begin
 if not exists(select 1 from public.mp_igc_admins where user_id=p_acteur) then raise exception 'Direction requise' using errcode='42501';end if;
 select * into m from public.mp_maquis where id=p_maquis for update;
 if not found then raise exception 'Maquis introuvable';end if;
 if p_action='suspendre' then
   if m.statut='suspendu' then return m.statut;end if;
   update public.mp_maquis set statut_avant_suspension=m.statut,statut='suspendu' where id=p_maquis;
   v_statut:='suspendu';
 elsif p_action='reactiver' then
   if m.statut<>'suspendu' then return m.statut;end if;
   v_statut:=case when m.statut_avant_suspension='en_attente' then 'en_attente'
      when m.periode_abonnement='gratuit' or m.expire_le>now() then 'actif'
      when m.statut_avant_suspension='expire' or m.expire_le is not null then 'expire'
      else 'en_attente' end;
   update public.mp_maquis set statut=v_statut,statut_avant_suspension=null where id=p_maquis;
 else raise exception 'Action invalide';
 end if;
 insert into mp_interne.journal_acces(acteur,maquis_id,action) values(p_acteur,p_maquis,p_action);
 return v_statut;
end;
$$;
revoke all on function public.mp_direction_acces_statut(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.mp_direction_acces_statut(uuid,uuid,text) to service_role;

-- Révoquer les sessions suite à un changement d'identifiant. Les refresh
-- tokens sont supprimés par la FK en cascade ; mp_role refuse l'ancien JWT.
create function mp_interne.direction_acces_fin(p_acteur uuid,p_maquis uuid,p_action text,p_cible uuid)
 returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.mp_igc_admins where user_id=p_acteur) then raise exception 'Direction requise' using errcode='42501';end if;
 if p_action in ('telephone','mot_de_passe') then
  if not exists(select 1 from public.mp_maquis q join public.mp_membres m on m.maquis_id=q.id
     where q.id=p_maquis and q.proprietaire_uid=p_cible and m.user_id=p_cible and m.role='proprietaire' and m.actif) then raise exception 'Propriétaire introuvable';end if;
 elsif p_action='code_gerant' then
  if not exists(select 1 from public.mp_membres where maquis_id=p_maquis and user_id=p_cible and role='gerant' and actif) then raise exception 'Gérant introuvable';end if;
 else raise exception 'Action invalide';
 end if;
 delete from auth.sessions where user_id=p_cible;
 insert into mp_interne.journal_acces(acteur,maquis_id,cible,action) values(p_acteur,p_maquis,p_cible,p_action);
 return true;
end;
$$;
revoke all on function mp_interne.direction_acces_fin(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function mp_interne.direction_acces_fin(uuid,uuid,text,uuid) to service_role;
grant usage on schema mp_interne to service_role;
grant insert on mp_interne.journal_acces to service_role;
grant usage on sequence mp_interne.journal_acces_id_seq to service_role;
create function public.mp_direction_acces_fin(p_acteur uuid,p_maquis uuid,p_action text,p_cible uuid)
 returns boolean language sql security invoker set search_path='' as $$
 select mp_interne.direction_acces_fin(p_acteur,p_maquis,p_action,p_cible);
$$;
revoke all on function public.mp_direction_acces_fin(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.mp_direction_acces_fin(uuid,uuid,text,uuid) to service_role;

-- Une proposition de catalogue ne doit pas contourner la suspension.
alter policy mp_catalogue_soumettre_proposition on public.mp_catalogue_produits
 with check (cree_par=(select auth.uid()) and statut='en_attente' and seed_reference is null
  and public.mp_role(maquis_id) is not null);
