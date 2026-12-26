# MaquisPro — Cuisine & Restauration

Le module est indépendant du catalogue des boissons. Un propriétaire peut choisir le mode boissons (défaut), mixte ou restauration. Aucun établissement existant n'est activé automatiquement. Les données des deux activités sont conservées. Le mode restauration masque les écrans boissons et bloque leurs nouvelles ventes.

## Exemple
- Créer « Poulet » en pièces, « Attiéké » en kg, « Poisson » en pièces, « Porc » en kg.
- Approvisionner en indiquant la quantité et le coût unitaire (coût moyen pondéré).
- Créer « Poulet + attiéké » : 1 poulet, 0,250 kg d'attiéké, prix libre.
- Vendre deux portions : PostgreSQL déduit 2 poulets et 0,500 kg d'attiéké ; la recette rejoint la caisse actuelle.
- Enregistrer les pertes avec motif et les comptages physiques (écarts sans correction automatique).

Le propriétaire crée les ingrédients, plats et tarifs ; les responsables enregistrent les achats, pertes et inventaires. Le serveur voit uniquement les prix de vente, quantités disponibles et ses propres ventes. Les achats stockés ne sont pas déduits une seconde fois comme charges : la marge utilise le coût des ingrédients vendus. Les pertes sont tracées séparément et leur coût estimé est retranché du bénéfice net du jour.

## Mise en service (après tests)
Le script SQL de recette autonome est `supabase/cuisine-restauration.sql`. Après validation, créer une migration horodatée avec la CLI Supabase et la tester sur base indépendante avant application au projet MaquisPro. Vérifier que le schéma `mp_cuisine_private` reste non exposé, RLS active et sans accès direct. Le RPC public invoker ne délègue qu'à une fonction privée qui contrôle le membre authentifié et son maquis. Ne pas ouvrir le verrou global des ventes pendant les essais. Le mode simulation n'écrit aucune vente.

Le front tolère l'absence du RPC lors d'une installation progressive ; l'absence du module ne doit jamais activer Cuisine. Ne pas fusionner avant la réussite des tests et une recette métier sur téléphone et ordinateur. Aucune modification de la base en production n'est nécessaire pour ouvrir la PR.
