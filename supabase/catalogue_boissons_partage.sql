-- MaquisPro — catalogue mondial partagé des boissons.
-- Migration additive : ne modifie aucune vente, aucun stock, ni les prix des maquis.
create table if not exists public.mp_catalogue_boissons (
  id uuid primary key default gen_random_uuid(),
  code_barres text not null unique check (code_barres ~ '^[0-9]{8,14}$'),
  nom text not null check (length(trim(nom)) between 1 and 120),
  marque text not null default '',
  categorie text not null default 'Autres',
  volume text not null default '',
  emballage text not null default '',
  image_url text not null default '',
  source_donnees text not null default 'saisie_maquispro',
  cree_par uuid not null references auth.users(id),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);
create index if not exists mp_catalogue_boissons_nom_idx on public.mp_catalogue_boissons (lower(nom));
alter table public.mp_catalogue_boissons enable row level security;
revoke all on public.mp_catalogue_boissons from public, anon, authenticated;
grant select on public.mp_catalogue_boissons to authenticated;
drop policy if exists mp_catalogue_boissons_read on public.mp_catalogue_boissons;
create policy mp_catalogue_boissons_read on public.mp_catalogue_boissons for select to authenticated using (auth.uid() is not null);

create or replace function public.mp_enregistrer_catalogue_boisson(
  p_maquis uuid, p_code text, p_nom text, p_marque text default '',
  p_categorie text default 'Autres', p_volume text default '',
  p_emballage text default '', p_image_url text default '',
  p_source text default 'saisie_maquispro'
) returns public.mp_catalogue_boissons
language plpgsql security definer set search_path = ''
as $$
declare v_row public.mp_catalogue_boissons%rowtype;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if not coalesce(public.mp_role(p_maquis) in ('proprietaire','gerant'), false)
     or not public.mp_est_actif(p_maquis) then raise exception 'Accès responsable requis et licence active'; end if;
  if p_code is null or p_code !~ '^[0-9]{8,14}$' then raise exception 'Code-barres invalide : 8 à 14 chiffres requis'; end if;
  if p_nom is null or length(trim(p_nom)) not between 1 and 120 then raise exception 'Nom du produit obligatoire'; end if;
  if length(coalesce(p_marque,''))>100 or length(coalesce(p_categorie,''))>80 or length(coalesce(p_volume,''))>40 or length(coalesce(p_emballage,''))>60 or length(coalesce(p_image_url,''))>1000 then raise exception 'Une information dépasse la longueur autorisée'; end if;
  if coalesce(p_image_url,'')<>'' and p_image_url !~ '^https://[^[:space:]]+$' then raise exception 'L’adresse de la photo doit commencer par https://'; end if;
  insert into public.mp_catalogue_boissons(code_barres,nom,marque,categorie,volume,emballage,image_url,source_donnees,cree_par)
  values(p_code,trim(p_nom),trim(coalesce(p_marque,'')),coalesce(nullif(trim(p_categorie),''),'Autres'),trim(coalesce(p_volume,'')),trim(coalesce(p_emballage,'')),trim(coalesce(p_image_url,'')),coalesce(nullif(trim(p_source),''),'saisie_maquispro'),auth.uid())
  on conflict(code_barres) do update set nom=excluded.nom,
    marque=case when excluded.marque<>'' then excluded.marque else public.mp_catalogue_boissons.marque end,
    categorie=case when excluded.categorie<>'Autres' then excluded.categorie else public.mp_catalogue_boissons.categorie end,
    volume=case when excluded.volume<>'' then excluded.volume else public.mp_catalogue_boissons.volume end,
    emballage=case when excluded.emballage<>'' then excluded.emballage else public.mp_catalogue_boissons.emballage end,
    image_url=case when excluded.image_url<>'' then excluded.image_url else public.mp_catalogue_boissons.image_url end,
    modifie_le=now()
  returning * into v_row;
  return v_row;
end; $$;
revoke all on function public.mp_enregistrer_catalogue_boisson(uuid,text,text,text,text,text,text,text,text) from public,anon;
grant execute on function public.mp_enregistrer_catalogue_boisson(uuid,text,text,text,text,text,text,text,text) to authenticated;
