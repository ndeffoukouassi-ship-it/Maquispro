# Catalogue commun MaquisPro — version Supabase

La page **Catalogue commun** liste les boissons publiées, avec recherche par nom, contenance (par exemple « Bock canette 50 cl »), filtre fournisseur et pagination de 24 références. La lecture est partagée par tous les utilisateurs authentifiés. Les propriétaires et gérants peuvent sélectionner une référence et saisir leurs prix ; la fonction existante ajoute uniquement une fiche au stock de leur maquis, à quantité zéro. Aucun paiement, vente ou approvisionnement n'est créé par cette consultation ou sélection.

## Base initiale
70 références : 27 formats publiés, 43 fiches en attente de vérification. Les fiches dont l'emballage est inconnu restent en attente. Quatre liens de photos officielles sont renseignés ; la photo absente ou inaccessible ne bloque pas le catalogue. Aucun EAN n'est inventé. Les vins importés restent à vérifier, notamment leur fermeture.

La migration ajoute provenance, fournisseur et identifiant d'import stable. Les imports IGC n'ont pas de propriétaire/maquis artificiel. Les propositions des utilisateurs restent nominatives et limitées à leurs maquis ; les clients ne peuvent pas créer un import IGC. Les politiques de lecture/modération et les contrôles de rôle/licence de l'ajout au stock sont conservés. Le nom du produit ajouté au stock comprend son contenant pour distinguer canette et bouteille.

## Enrichissement
Un utilisateur peut rechercher un code-barres et soumettre une fiche manquante. L'Administrateur consulte et modère les propositions. Les 43 brouillons doivent être complétés et vérifiés dans Supabase avant publication ; l'écran actuel de modération ne permet pas encore d'éditer les champs. Réutiliser les identifiants existants et vérifier marque, contenance et contenant avant toute nouvelle insertion. Les imports avec la même seed_reference utilisent ON CONFLICT DO NOTHING et ne remplacent pas les décisions/modifications de l'Administrateur.

## Validation
Compilation Vite et tests Node. Un test DOM local vérifie liste, sélection, transmission des prix et refus d'une sélection après changement de maquis. Tests SQL en transaction pour visibilité des références publiées, absence de brouillons et refus des imports par un client. Le fichier supabase-catalogue-fixture.sql est réservé à la CI : il représente le catalogue partagé préexistant dans le projet pilote ; ne pas l'exécuter en production.

L'import en production conserve les empreintes des stocks et ventes existants. Les avis de sécurité Supabase préexistants (fonctions exposées, protection des mots de passe) sont hors périmètre de ce changement ; aucune nouvelle autorisation anonyme n'est ajoutée. Référence : https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
