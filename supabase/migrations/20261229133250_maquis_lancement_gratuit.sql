-- Période de lancement gratuite, sans échéance arbitraire.
-- Les licences payantes, suspensions et échéances historiques restent conservées.
alter table public.mp_maquis drop constraint mp_maquis_periode_abonnement_check;
alter table public.mp_maquis add constraint mp_maquis_periode_abonnement_check
 check (periode_abonnement in ('mensuel','annuel','gratuit'));

create or replace function public.mp_est_actif(p_maquis uuid)
 returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.mp_maquis m
  where m.id=p_maquis and m.statut='actif'
    and (m.periode_abonnement='gratuit' or m.expire_le>now()));
$$;
revoke execute on function public.mp_est_actif(uuid) from public,anon;
grant execute on function public.mp_est_actif(uuid) to authenticated,service_role;

-- Uniquement l'Edge Function, après contrôle du commercial et création des identités.
create or replace function public.mp_dossier_terrain(actor uuid,owner_id uuid,manager_id uuid,etablissement text,ville text,tel text)
 returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 if exists(select from public.mp_igc_admins where user_id=actor)
 or not exists(select from public.mp_commerciaux where user_id=actor and actif) then raise exception 'Accès refusé'; end if;
 insert into public.mp_maquis(nom,ville,telephone,proprietaire_uid,statut,periode_abonnement,active_le)
 values(etablissement,ville,tel,owner_id,'actif','gratuit',now()) returning id into mid;
 insert into public.mp_membres(maquis_id,user_id,role) values(mid,owner_id,'proprietaire'),(mid,manager_id,'gerant');
 return mid;
end;
$$;
revoke execute on function public.mp_dossier_terrain(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.mp_dossier_terrain(uuid,uuid,uuid,text,text,text) to service_role;

-- Rendre gratuits uniquement les dossiers non payants, complets et non suspendus.
-- L'échéance existante, lorsqu'elle existe, est gardée pour la reprise des abonnements.
update public.mp_maquis m
set statut='actif',periode_abonnement='gratuit',active_le=coalesce(m.active_le,now())
where m.statut in ('en_attente','actif') and m.periode_abonnement is null
 and not exists(select 1 from public.mp_reglements r where r.maquis_id=m.id)
 and exists(select 1 from public.mp_membres mm where mm.maquis_id=m.id and mm.user_id=m.proprietaire_uid and mm.role='proprietaire' and mm.actif)
 and exists(select 1 from public.mp_membres mm where mm.maquis_id=m.id and mm.role='gerant' and mm.actif);
