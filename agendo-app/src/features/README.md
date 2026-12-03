# features

Fonctionnalités métier : composants, hooks et logique d'un écran (voir docs/architecture.md).
Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

## `subjects/` — onglet Matières (étape 2.8, version minimale ; composants Néon depuis 3.0)

| Fichier | Rôle |
|---|---|
| `SubjectsPage.tsx` | États : ouverture de la base, mode secours, chargement, erreur de lecture (Réessayer), liste vide, grille |
| `AddSubjectForm.tsx` | Feuille du bas : nom, couleur, icône ; saisie gardée en cas d'erreur ; un seul enregistrement à la fois (feuille non fermable pendant l'écriture) |
| `useSubjects.ts` | Lecture et ajout par le **dépôt des matières** (Zod + intégrité + transaction) ; liste relue automatiquement après chaque écriture (`useLiveData`) |
| `subjects.ts` | Couleurs et icônes du catalogue, noms (catalogue traduit ou personnalisé), tri, contrôle du nom, messages d'erreur |
| `AppearanceFields.tsx` | Choix de la couleur et de l'icône (boutons radio), partagé avec la configuration ; garde une valeur hors palette |

## `setup/` — premier lancement et Réglages (étape 3.1)

| Fichier | Rôle |
|---|---|
| `setup.ts` | Logique pure : choix (cantons, types, établissements, degrés), contrôles (prénom, école, année, périodes), résumé honnête des règles, découpage proposé des périodes, matières du catalogue |
| `save.ts` | `completeSetup()` : tout le premier lancement en **une** transaction ; `updateProfile()` (prénom ou école, le reste du profil gardé, `expectedRev`) ; `setCurrentYear()` ; messages d'erreur |
| `useConfiguration.ts` | Profil, réglages, année affichée et ses périodes, matières, relus après chaque écriture |
| `SetupGate.tsx` | Base prête et configuration non terminée → premier lancement en plein écran ; sinon l'application. Reprend les réponses déjà enregistrées |
| `Onboarding.tsx` | 6 étapes courtes (prénom facultatif, canton et type, établissement et degré, dates, périodes, matières) ; rien n'est écrit avant « Terminer » |
| `SchoolFields.tsx` | Champs « école » et carte « Ce qu'Agendo sait de ton école » (statuts réels des règles) |
| `YearFields.tsx` | Dates de l'année, nombre de périodes (aucun présélectionné), dates de chaque période |
| `SubjectPicker.tsx` | Matières suggérées et options cochables, personnalisables (nom, couleur, icône) ; matières créées ; jamais de doublon |
| `SettingsPage.tsx` | Réglages : résumé et modification de chaque partie, sans réinitialiser |
| `SettingsSheets.tsx` | Feuilles de modification (prénom, école, année et périodes, ajout de matières) |
| `Setup.module.css` | Styles (maquette `agendo/01-onboarding.html`) |

Règles de la configuration :
- Rien n'est supposé : canton, type, établissement, degré, dates et nombre de périodes sont choisis
  par l'élève. Le libellé de l'année et le découpage égal des périodes sont de simples propositions.
- Aucune règle non vérifiée n'est présentée comme officielle : la carte des règles compte les
  règles vérifiées, à confirmer et laissées au choix ; un canton d'exemple est signalé.
- Les matières du profil sont des suggestions ; une matière déjà présente n'est jamais recréée.
- Tout se corrige ensuite dans Réglages (`#/settings`, bouton ⚙️ de l'onglet Matières) sans
  réinitialiser et sans perdre de matières, cours, devoirs ou notes. Une période qui contient des
  notes ne peut pas être retirée (refus `inUse`, rien n'est écrit).
- Une feuille ouverte dans un formulaire arrête la propagation de son envoi (portail React).

## `backup/` — Sauvegarde dans l'interface (étape 3.2)

| Fichier | Rôle |
|---|---|
| `backup.ts` | Logique pure : lignes de l'aperçu (fichier / appareil), corbeille, résumé d'une copie, date « JJ.MM.AAAA à HH:MM », rappel d'export (30 jours), messages d'échec (« Rien n'a été modifié ») |
| `actions.ts` | `exportData()` (fichier versionné, lecture seule), `markExported()`, `prepareRestore()` (lecture et contrôle du fichier, aperçu, place ; n'écrit rien), `restoreFromFile()` (copie de sécurité + remplacement en UNE transaction), `restoreCopy()` (annuler) |
| `useBackupStatus.ts` | Données, dernier export et copies de sécurité, relus après chaque écriture |
| `BackupPage.tsx` | Écran `#/settings/backup` : exporter, restaurer, « Annuler la restauration », copies de sécurité, protection du stockage |
| `RestorePreview.tsx` | Aperçu avant restauration : origine du fichier, tableau « Ce qui va changer », corbeille, avertissements, accord explicite pour les incohérences |
| `BackupReminder.tsx` | Rappel d'export en haut des onglets (30 jours), « Exporter maintenant » ou « Plus tard » |
| `Backup.module.css` | Styles (cartes Néon, tableau de l'aperçu, rappel) |

Règles de la sauvegarde :
- Export : `agendo-AAAA-MM-JJ.json`, format `agendo-backup` version `formatVersion` ; toutes les collections, la
  corbeille, le journal des suppressions et les réglages (jamais l'identifiant d'appareil ni les règles
  officielles). Le fichier porte `lastBackupAt` = son heure d'export. Téléchargé sur l'appareil, aucun envoi.
- Restauration : fichier lu et contrôlé AVANT toute écriture (taille, JSON, format, version, schéma complet,
  doublons) ; refusé avec un message clair sinon. Aperçu obligatoire ; incohérences acceptées seulement en
  cochant l'accord. Puis UNE transaction : copie de sécurité des données actuelles, remplacement complet ;
  au moindre échec, IndexedDB annule tout (jamais d'état partiel).
- Annuler : remet la copie de sécurité (elle-même précédée d'une copie : rien n'est perdu). Les 3 dernières
  copies sont gardées et listées.
- Rappel : 30 jours après le dernier export ; sans export, 30 jours après la fin du premier lancement ;
  jamais sans données. Protection du stockage : état réel et demande au navigateur.

Règles communes à tous les écrans (lot 3) :
- Composants de `src/ui/components/` (boutons, feuilles, confirmations, états, messages) ; aucun texte
  en dur (i18n).
- Données lues avec `useLiveData()` (src/app/live.ts) : relues seules après chaque écriture.
- Date et heure lues avec `useNow()` / `useToday()` (src/app/clock.tsx), puis passées aux requêtes
  pures de `src/services/queries/` ; jamais `new Date()` dans un écran.
- Après une écriture : message temporaire (`useToast()`), avec « Annuler » quand l'action est
  réversible.

Règles de l'onglet Matières :
- L'interface ne parle jamais à Dexie : `useDatabase()` (src/app/database.tsx) donne les dépôts ;
  la base est ouverte une seule fois au démarrage (main.tsx).
- Le formulaire fait un contrôle de confort (nom vide, 40 caractères) ; la validation qui fait foi
  est celle du dépôt, avant chaque écriture.
- Matières archivées ou supprimées : cachées. Ordre alphabétique (accents compris).
- Une nouvelle matière compte par défaut dans la moyenne générale (déclaration de l'élève) ; les
  règles officielles du profil décident quand elles tranchent.
- Pas encore disponible : modifier, archiver, supprimer une matière, enseignant et salle (étape 3.3).
  Les suggestions du profil scolaire sont proposées au premier lancement et dans Réglages (3.1).
