-- CI uniquement : état du catalogue partagé déjà présent sur le projet pilote.
create table public.mp_catalogue_produits (
 id uuid primary key default gen_random_uuid(), code_barres text,
 nom text not null check(length(trim(nom)) between 1 and 160),
 marque text not null default '', categorie text not null check(categorie in ('eau','sodas_jus','boissons_energisantes','biere','vins_spiritueux','autres')),
 volume_ml integer not null default 0 check(volume_ml between 0 and 100000),
 conditionnement text not null default '',photo_url text,
 source_donnees text not null default 'saisie_manuelle' check(source_donnees in ('saisie_manuelle','open_food_facts','autre')),
 statut text not null default 'en_attente' check(statut in ('en_attente','publie','rejete')),
 cree_par uuid not null references auth.users(id),maquis_id uuid not null references public.mp_maquis(id),
 cree_le timestamptz not null default now(),modifie_le timestamptz not null default now()
);
alter table public.mp_catalogue_produits enable row level security;
grant select,insert,update,delete on public.mp_catalogue_produits to authenticated;
create policy mp_catalogue_lire_publies_ou_admin on public.mp_catalogue_produits for select to authenticated using(statut='publie' or public.mp_est_admin_igc());
create policy mp_catalogue_soumettre_proposition on public.mp_catalogue_produits for insert to authenticated with check(cree_par=auth.uid() and statut='en_attente' and exists(select 1 from public.mp_membres m where m.maquis_id=mp_catalogue_produits.maquis_id and m.user_id=auth.uid() and m.actif));
alter table public.mp_boissons add column catalogue_produit_id uuid references public.mp_catalogue_produits(id);
create unique index mp_boissons_maquis_catalogue_unique on public.mp_boissons(maquis_id,catalogue_produit_id) where catalogue_produit_id is not null;
create function public.mp_ajouter_boisson_catalogue(p_maquis uuid,p_catalogue_produit uuid,p_achat integer,p_vente integer) returns uuid language plpgsql as $$ begin raise exception 'Fixture préexistante';end $$;
revoke all on function public.mp_ajouter_boisson_catalogue(uuid,uuid,integer,integer) from public,anon;
grant execute on function public.mp_ajouter_boisson_catalogue(uuid,uuid,integer,integer) to authenticated;
create policy mp_catalogue_admin_modifier on public.mp_catalogue_produits for update to authenticated using(public.mp_est_admin_igc()) with check(public.mp_est_admin_igc());
create policy mp_catalogue_admin_supprimer on public.mp_catalogue_produits for delete to authenticated using(public.mp_est_admin_igc());
