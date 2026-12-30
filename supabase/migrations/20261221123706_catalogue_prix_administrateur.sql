-- Prix communs de référence : aucun prix/stock/vente de maquis modifié.
BEGIN;
ALTER TABLE public.mp_catalogue_produits
 ADD COLUMN prix_achat_reference integer CHECK (prix_achat_reference IS NULL OR prix_achat_reference BETWEEN 0 AND 1000000000),
 ADD COLUMN prix_vente_reference integer CHECK (prix_vente_reference IS NULL OR prix_vente_reference BETWEEN 1 AND 1000000000);
-- Seuls les Administrateurs IGC existants peuvent créer une fiche centrale sans maquis.
CREATE POLICY mp_catalogue_admin_creer ON public.mp_catalogue_produits
 FOR INSERT TO authenticated
 WITH CHECK (public.mp_est_admin_igc()
  AND cree_par=(SELECT auth.uid()) AND maquis_id IS NULL
  AND seed_reference LIKE 'ADMIN-%' AND source_donnees='autre');
COMMENT ON COLUMN public.mp_catalogue_produits.prix_achat_reference IS 'Prix suggéré pour les nouveaux ajouts ; ne modifie jamais mp_boissons.prix_achat.';
COMMENT ON COLUMN public.mp_catalogue_produits.prix_vente_reference IS 'Prix suggéré pour les nouveaux ajouts ; ne modifie jamais mp_boissons.prix_vente.';
COMMIT;
