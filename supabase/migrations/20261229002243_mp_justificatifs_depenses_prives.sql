-- Justificatifs de dépense privés ; ne modifie pas les dépenses antérieures.
alter table public.mp_depenses add column recu_path text;
alter table public.mp_depenses add constraint mp_depenses_recu_path_check
 check (recu_path is null or (auteur_uid is not null and recu_path=maquis_id::text||'/'||auteur_uid::text||'/'||id::text||'.jpg'));
create unique index mp_depenses_recu_unique on public.mp_depenses(recu_path) where recu_path is not null;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('mp-recus-depenses','mp-recus-depenses',false,1200000,array['image/jpeg']);

-- L'auteur ne peut téléverser que dans son propre établissement et son dossier.
-- Les justificatifs ne sont ni publics, ni modifiables/supprimables par les clients.
create policy mp_receipt_insert on storage.objects for insert to authenticated
 with check (
  bucket_id='mp-recus-depenses' and
  case when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$'
    then split_part(name,'/',2)=(select auth.uid())::text
      and public.mp_role(split_part(name,'/',1)::uuid) in ('proprietaire','gerant')
      and public.mp_est_actif(split_part(name,'/',1)::uuid)
    else false end
 );
create policy mp_receipt_read on storage.objects for select to authenticated
 using (
  bucket_id='mp-recus-depenses' and
  case when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$'
    then public.mp_role(split_part(name,'/',1)::uuid) in ('proprietaire','gerant')
      and (split_part(name,'/',2)=(select auth.uid())::text
        or exists(select 1 from public.mp_depenses d where d.recu_path=storage.objects.name))
    else false end
 );

-- Ecriture privilégiée dans un schéma non exposé ; le RPC public n'élève pas les privilèges.
create schema if not exists mp_interne;
revoke all on schema mp_interne from public;
grant usage on schema mp_interne to authenticated;
create function mp_interne.enregistrer_depense(p_maquis uuid,p_operation uuid,p_libelle text,p_montant integer,p_recu_path text)
 returns uuid language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid();
 v_dep public.mp_depenses%rowtype;
begin
 if v_uid is null or not coalesce(public.mp_role(p_maquis) in ('proprietaire','gerant'),false)
    or not public.mp_est_actif(p_maquis) then raise exception 'Accès interdit ou licence inactive.' using errcode='42501'; end if;
 if p_operation is null or p_libelle is null or length(trim(p_libelle)) not between 1 and 140
    or p_montant is null or p_montant not between 1 and 1000000000 then raise exception 'Dépense invalide.'; end if;
 if p_recu_path is not null then
   if p_recu_path is distinct from p_maquis::text||'/'||v_uid::text||'/'||p_operation::text||'.jpg'
      or not exists(select 1 from storage.objects o where o.bucket_id='mp-recus-depenses' and o.name=p_recu_path and o.owner_id=v_uid::text) then
     raise exception 'Justificatif absent ou non autorisé.' using errcode='42501';
   end if;
 end if;
 insert into public.mp_depenses(id,maquis_id,libelle,montant,auteur_uid,recu_path)
  values(p_operation,p_maquis,trim(p_libelle),p_montant,v_uid,p_recu_path)
  on conflict(id) do nothing;
 select * into v_dep from public.mp_depenses where id=p_operation;
 if not found or v_dep.maquis_id is distinct from p_maquis or v_dep.auteur_uid is distinct from v_uid
    or v_dep.libelle is distinct from trim(p_libelle) or v_dep.montant is distinct from p_montant
    or v_dep.recu_path is distinct from p_recu_path then
   raise exception 'Identifiant de dépense déjà utilisé.' using errcode='23505';
 end if;
 return v_dep.id;
end $$;
revoke all on function mp_interne.enregistrer_depense(uuid,uuid,text,integer,text) from public,anon;
grant execute on function mp_interne.enregistrer_depense(uuid,uuid,text,integer,text) to authenticated;
create function public.mp_enregistrer_depense(p_maquis uuid,p_operation uuid,p_libelle text,p_montant integer,p_recu_path text default null)
 returns uuid language sql security invoker set search_path='' as $$
 select mp_interne.enregistrer_depense(p_maquis,p_operation,p_libelle,p_montant,p_recu_path);
$$;
revoke all on function public.mp_enregistrer_depense(uuid,uuid,text,integer,text) from public,anon;
grant execute on function public.mp_enregistrer_depense(uuid,uuid,text,integer,text) to authenticated;
