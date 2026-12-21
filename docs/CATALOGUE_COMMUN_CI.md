# Catalogue commun MaquisPro — version Supabase

La page **Catalogue commun** liste les boissons publiées, avec recherche par nom, contenance (par exemple « Bock canette 50 cl »), filtre fournisseur et pagination de 24 références. La lecture est partagée par tous les utilisateurs authentifiés. Les propriétaires et gérants peuvent sélectionner une référence et saisir leurs prix ; la fonction existante ajoute uniquement une fiche au stock de leur maquis, à quantité zéro. Aucun paiement, vente ou approvisionnement n'est créé par cette consultation ou sélection.

## Base initiale
70 références : 27 formats publiés, 43 fiches en attente de vérification. Les fiches dont l'emballage est inconnu restent en attente. Quatre liens de photos officielles sont renseignés ; la photo absente ou inaccessible ne bloque pas le catalogue. Aucun EAN n'est inventé. Les vins importés restent à vérifier, notamment leur fermeture.

La migration ajoute provenance, fournisseur et identifiant d'import stable. Les imports IGC n'ont pas de propriétaire/maquis artificiel. Les propositions des utilisateurs restent nominatives et limitées à leurs maquis ; les clients ne peuvent pas créer un import IGC. Les politiques de lecture/modération et les contrôles de rôle/licence de l'ajout au stock sont conservés. Le nom du produit ajouté au stock comprend son contenant pour distinguer canette et bouteille.

## Enrichissement
Un utilisateur peut rechercher un code-barres et soumettre une fiche manquante. L'Administrateur consulte et modère les propositions. L’Administrateur peut compléter les brouillons depuis « Modifier la fiche et les prix », puis choisir « Publier pour tous les comptes ». La publication depuis l’éditeur exige une contenance et un contenant renseignés. Réutiliser les identifiants existants et vérifier marque, contenance et contenant avant toute nouvelle insertion. Les imports avec la même seed_reference utilisent ON CONFLICT DO NOTHING et ne remplacent pas les décisions/modifications de l'Administrateur.

## Validation
Compilation Vite et tests Node. Un test DOM local vérifie liste, sélection, transmission des prix et refus d'une sélection après changement de maquis. Tests SQL en transaction pour visibilité des références publiées, absence de brouillons et refus des imports par un client. Le fichier supabase-catalogue-fixture.sql est réservé à la CI : il représente le catalogue partagé préexistant dans le projet pilote ; ne pas l'exécuter en production.

L'import en production conserve les empreintes des stocks et ventes existants. Les avis de sécurité Supabase préexistants (fonctions exposées, protection des mots de passe) sont hors périmètre de ce changement ; aucune nouvelle autorisation anonyme n'est ajoutée. Référence : https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable

## Création et prix par l’Administrateur
Dans **Administration IGC → Gérer le catalogue des boissons**, le bouton **Ajouter une boisson et ses prix** ouvre un formulaire central, même sans maquis sélectionné. Les prix d’achat et de vente de référence sont facultatifs : une absence reste inconnue, pas zéro. Ils préremplissent les nouveaux ajouts au stock et restent modifiables par le responsable pour son établissement. Modifier ces références ne réécrit pas les prix historiques ni ceux des fiches mp_boissons existantes.

Une nouvelle fiche Administrateur porte une référence ADMIN unique et l’identité de son auteur ; elle n’est pas attribuée artificiellement à un maquis. La création et la modification centrales sont vérifiées par les politiques Supabase, en plus des contrôles d’interface. Les tests SQL couvrent création, modification, refus non-admin et conservation des prix/stocks/ventes ; toute donnée de test est annulée par ROLLBACK.
