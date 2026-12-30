alter table public.mp_maquis drop constraint mp_maquis_installation_fcfa_check;
alter table public.mp_maquis alter column installation_fcfa set default 0;
update public.mp_maquis set installation_fcfa=0 where installation_fcfa<>0;
alter table public.mp_maquis add constraint mp_maquis_installation_fcfa_check check(installation_fcfa=0);
create or replace function public.mp_valider_reglement(p_maquis uuid,p_duree_mois integer,p_reference text,p_installation boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare prix int;
begin
 if not public.mp_est_admin_igc() then raise exception 'Accès refusé'; end if;
 if p_installation then raise exception 'Tarif obsolète. Actualisez MaquisPro.'; end if;
 select case when p_duree_mois=1 then mensualite_fcfa else annuel_fcfa end into strict prix from public.mp_maquis where id=p_maquis for update;
 insert into public.mp_reglements(reference,maquis_id,montant,installation,mois,valide_par) values(upper(trim(p_reference)),p_maquis,prix,false,p_duree_mois,auth.uid());
 return public.mp_activer_maquis(p_maquis,p_duree_mois);
end $$;
