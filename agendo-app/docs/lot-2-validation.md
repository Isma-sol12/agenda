# Agendo — Lot 2 : rapport de validation (étape 2.9)

Branche `agendo/lot-2-donnees`, Pull Request n° 2 (brouillon). **Rien n'est fusionné dans `main`.**
Ce document décrit l'état **réel** du code à la fin du lot 2. Le plan d'origine reste dans
`docs/architecture.md` ; les écarts entre ce plan et le code sont listés au § 7.

## 1. Étapes du lot 2

| Étape | Contenu | Commit |
|---|---|---|
| 2.0 | Préparation, règles de couches (ESLint) | `c685cf9` |
| 2.1 | Schémas Zod du domaine, identifiants, dates | `402f6ad` |
| 2.2 | Moteur de moyennes en entiers (centièmes), oracle indépendant, tests de propriétés | `89d33a8` |
| 2.3 | Base Dexie v1, dépôts, migrations, mode secours, quarantaine | `3d11564`, `9b1aa24` |
| 2.4 | Profils (cantons, types d'école, établissements), règles officielles par type d'école | `0fbe5c4`, `e403af0`, `b8a47d7` |
| 2.5 | Relations, suppressions en cascade et restauration | `cee5049` |
| 2.6 | Requêtes métier (horaire du jour, prochain cours, devoirs, moyennes) | `f4ccac3` |
| 2.7 | Sauvegarde : format, lecture sûre, import en une transaction, copies de sécurité | `ba4280e`, `57d1f16` |
| 2.8 | Accès de l'interface à la base, mode secours visible, onglet Matières minimal | `70901e3` |
| 2.9 | Documentation, cohérence documentation/code, ce rapport | (ce commit) |

## 2. Fonctionnalités réellement terminées

### Utilisables dans l'interface

- **Coquille de l'app** : 5 onglets (Aujourd'hui, Horaire, Devoirs, Moyennes, Matières), thème Néon,
  installable sur l'écran d'accueil, fonctionne hors ligne (service worker).
- **Onglet Matières** :
  - liste des matières (actives, non archivées), triée par nom ;
  - état vide avec explication, chargement, erreur de lecture avec « Réessayer » ;
  - ajout d'une matière : nom (1 à 40 caractères), couleur Néon, icône ;
  - erreurs claires (nom manquant, trop long, données refusées, stockage plein), la saisie est gardée ;
  - enregistrement persistant (IndexedDB), conservé après fermeture et hors ligne.
- **Mode secours** : si la base ne peut pas s'ouvrir, un message clair s'affiche avec
  « Télécharger mes données brutes » (quarantaine comprise). Rien n'est effacé automatiquement.

### Terminées dans le code, testées, mais pas encore reliées à l'interface

- **Moteur de moyennes** (`src/engine/grades/`) : moyennes de période, annuelle, générale, note visée,
  simulateur ; entièrement piloté par les règles (`GradingRules`), sans aucune valeur supposée.
- **Modèle de données** : 12 collections et le profil de l'élève, validés par Zod (années, périodes,
  vacances, enseignants, matières, cours et exceptions, devoirs, évaluations, notes, objectifs, grilles horaires).
- **Base locale** : dépôts (seul accès à Dexie), validation + contrôle d'intégrité avant chaque écriture,
  une transaction par opération, journal des suppressions, champs de synchronisation (`changesSince()`).
- **Suppressions** : cascade contrôlée et restauration.
- **Requêtes métier** : horaire d'un jour (semaines A/B, vacances, cours déplacés ou annulés),
  prochain cours, devoirs par échéance, moyennes avec les règles effectives.
- **Sauvegarde et restauration** : export, lecture sûre d'un fichier, aperçu, import, annulation
  de la restauration, copies de sécurité (détails au § 5).
- **Santé du stockage** : place utilisée, quota, demande de stockage persistant, rappel d'export.
- **Profils** : Genève (Collège, ECG, Commerce) et profil suisse générique, 16 établissements genevois.

## 3. Fonctionnalités encore absentes

| Fonctionnalité | Lot prévu (`docs/architecture.md` § 13) |
|---|---|
| Accueil / onboarding (canton, école, année, périodes) | Onboarding |
| Écran Aujourd'hui | Aujourd'hui V2 |
| Saisie et affichage de l'horaire | Horaire |
| Devoirs et évaluations | Devoirs et évaluations |
| Notes, moyennes, objectifs, simulateur (écrans) | Moyennes |
| Page d'une matière : modifier, archiver, supprimer une matière | Matières et réglages |
| Réglages (thème, langue, profil, réinitialisation) | Matières et réglages |
| **Export et restauration depuis l'interface** (le code existe, aucun bouton hors mode secours) | Sauvegarde |
| **Demande de stockage persistant** dans l'interface (le code existe, jamais appelé) | Sauvegarde |
| **Import des données de l'ancienne app** (`agenda-chavanne`) : fichiers reconnus, refusés pour l'instant | Sauvegarde |
| Langues autres que le français (seul `fr.json` existe) | Traduction |
| Composants du design system (§ 9) au-delà de la barre d'onglets | Design system |
| Absences, photos, partage d'horaire, notifications, import .ics | v1.1 et suivantes |
| Synchronisation entre appareils (seulement préparée) | non planifiée |

## 4. Règles scolaires encore à confirmer

Aucune règle n'est inventée : chaque règle a un statut (`verified`, `toConfirm`, `notImposed`) et les
règles « à confirmer » sont rendues par `yearAverages()` dans `unconfirmedRules`, pour être affichées.

| Profil | Vérifiées | À confirmer | Non imposées |
|---|---|---|---|
| **Collège de Genève** | 10 (échelle 1 à 6, notes au demi-point, seuil 4, moyennes arrondies au dixième aux 3 niveaux, agrégation à partir des moyennes arrondies, disciplines à poids égal) — RGymCG C 1 10.71 art. 4 et 22 à 26 ; REST C 1 10.31 art. 27 | 5 : sens de l'arrondi à mi-chemin (période, année, générale), période sans note, matière sans note — valeurs provisoires (`halfUp`, `skip`) signalées comme non confirmées | 3 : calcul de la note de période, disciplines exclues, découpage en périodes |
| **ECG** (RECG art. 14, 17, 20) | 0 | **18 / 18** (valeurs provisoires du fichier canton) | 0 |
| **École de commerce** (RCFPCom art. 21) | 0 | **18 / 18** ; coefficients des disciplines non inventés (1 par défaut) | 0 |
| **Suisse générique** | 0 | 18 / 18 | 0 |

Ces points doivent être levés **avant l'écran Moyennes**. Les tests (`src/profiles/catalog.test.ts`)
figent ces listes : passer une règle à « vérifiée » sans texte officiel cité fait échouer les contrôles
(`verifiedWithoutSource`).

## 5. Sécurité des données, sauvegardes et migrations

**Données sur l'appareil**
- Tout reste dans IndexedDB (base `agendo`), sans serveur ni service tiers ; police locale ;
  politique de sécurité du contenu (CSP) ajoutée au build (`vite.config.ts`).
- L'ancienne app n'est ni lue ni modifiée (clé `agenda-chavanne` jamais touchée).
- Aucun secret dans le dépôt.

**Écritures**
- Seuls les dépôts (`src/db/repositories/`) accèdent à Dexie (règle ESLint).
- Chaque écriture : validation Zod → contrôle d'intégrité → une seule transaction. En cas d'erreur
  (y compris stockage plein), **rien** n'est écrit ; le code d'erreur est stable (`RepositoryError`).
- Données illisibles au démarrage : mises en **quarantaine**, jamais effacées automatiquement.

**Sauvegardes** (format `agendo-backup`, version 1)
- Fichier de plus de 5 Mo refusé **avant lecture** ; la lecture ne lève jamais d'erreur (un code par refus).
- Doublons d'identifiants toujours refusés ; incohérences refusées sauf accord explicite
  (`allowIntegrityIssues.acknowledgedCount` égal au nombre réel).
- Import en **une transaction**, après une **copie de sécurité** (3 gardées) ; restauration annulable.
- Réglages inclus, identifiant d'appareil jamais remplacé ; règles officielles jamais dans une sauvegarde.
- Éléments en quarantaine absents de l'export normal (nombre signalé), présents dans l'export brut.
- Export de plus de 5 Mo produit quand même, avec avertissement (non réimportable dans cette version).

**Migrations**
- Version 1 figée par un test ; toute modification = nouvelle version.
- Copie complète avant chaque migration ; si une migration échoue, IndexedDB annule tout,
  la base reste intacte et l'app passe en mode secours.

**Risques restants** (pas des défauts du code, des étapes à venir)
- Tant que l'export n'est pas dans l'interface, l'élève ne peut pas sauvegarder ses matières
  (hors mode secours).
- Le stockage persistant n'est pas encore demandé : sur iPhone, Safari peut effacer les données d'un
  site non installé après une longue période sans visite. **Installer Agendo sur l'écran d'accueil**
  avant d'y mettre des données réelles.

## 6. CI, couverture, build et audit

| Contrôle | Résultat (étape 2.9) |
|---|---|
| Typage strict (`npm run typecheck`) | 0 erreur |
| Règles de code (`npm run lint`) | 0 erreur |
| Tests unitaires (`npm run test:coverage`) | 42 fichiers, 993 tests, tous réussis |
| Couverture | 100 % (lignes, branches, fonctions, instructions) sur `engine`, `domain`, `profiles`, `db`, `services`, `utils`, `features`, `i18n` et l'accès à la base de `app/` ; seul `app/pwa.ts` (enregistrement du service worker) est couvert par les tests de bout en bout |
| Cohérence documentation/code | `tests/unit/docs.test.ts` : chaque fichier source décrit dans le README de sa couche, chaque fichier et commande cités existent, chaque « 100 % » annoncé est un seuil réel |
| Build (`npm run build`) | reproductible : `app/` identique aux sources ; gzip : app 27 Ko, React 78 Ko, Dexie 33 Ko, Zod 26 Ko |
| Tests de bout en bout (`npm run test:e2e`) | 12 réussis (iPhone 13 émulé, version compilée sous `/agenda/app/`, hors ligne compris) |
| `npm audit` | 0 vulnérabilité |
| CI GitHub (`agendo-ci`) | tous les contrôles ci-dessus à chaque push ; résultat du commit 2.9 indiqué dans la Pull Request |

## 7. Écarts entre le plan (`docs/architecture.md`) et le code

Le plan reste la référence des lots à venir ; voici ce qui diffère au lot 2.

| Plan | Code au lot 2 |
|---|---|
| Table `tombstones` | `deletionLog` (journal des suppressions, avec lot de suppression pour la restauration) |
| 18 tables, dont absences et pièces jointes | 18 tables (12 collections, profil, `meta`, `settings`, `deletionLog`, `quarantine`, `snapshots`) ; absences et photos reportées (v1.1) |
| `engine/grades/fixed.ts`, `rules.ts` | `centi.ts` (dans `domain/`), `fraction.ts`, `rounding.ts` ; règles lues dans `profiles/grading.ts` |
| `profiles/loader.ts` | `profiles/catalog.ts` + `schemas.ts` + `grading.ts` |
| `services/clock.ts` | pas d'horloge globale : la date est passée en paramètre (fonctions pures) |
| `services/legacy/` | reporté ; les fichiers de l'ancienne app sont reconnus (`legacyApp`) et refusés |
| `i18n/useT.ts`, `format.ts`, 6 langues | `i18n/index.ts` (`t`, `isTranslationKey`), français seulement |
| `pages/` un fichier par écran | `pages/PlaceholderPage.tsx` ; l'onglet Matières est dans `features/subjects/` |
| Numérotation : lots 2 (moteur), 3 (stockage), 4 (profils) | regroupés dans ce « lot 2 — données » |

## 8. Tester Agendo

### Sur ordinateur

Prérequis : Node (version de `agendo-app/.nvmrc`), Git.

```bash
git clone https://github.com/Isma-sol12/agenda.git
cd agenda && git checkout agendo/lot-2-donnees
cd agendo-app
npm ci                      # installation reproductible
npm run check               # typage, règles, tests + couverture, build
npm run dev                 # version de développement (adresse affichée par Vite)
node scripts/serve-pages.mjs  # version compilée, comme GitHub Pages : http://localhost:4173/agenda/app/
npm run test:e2e            # tests de bout en bout (Playwright)
```

À vérifier à la main sur `http://localhost:4173/agenda/app/` (Chrome ou Safari) :
1. Onglet **Matières** : message « Aucune matière pour l'instant ».
2. « Ajouter une matière » : enregistrer sans nom → message, rien n'est créé.
3. Ajouter « Chimie », couleur Cyan, icône 🧪 → la carte apparaît, avec la couleur choisie.
4. Recharger la page → la matière est toujours là.
5. Outils de développement → Réseau → « Hors ligne », recharger → l'app s'affiche, on peut ajouter une matière.
6. Outils de développement → Application → IndexedDB → base `agendo` : la matière est dans `subjects`.
7. La clé `agenda-chavanne` de l'ancienne app (si présente) n'a pas changé.

### Sur iPhone

L'adresse publique `https://isma-sol12.github.io/agenda/app/` ne montrera ce lot **qu'après une fusion
dans `main`** (GitHub Pages publie `main`). Avant, deux possibilités :

- **Réseau local** (sans hors ligne) : l'ordinateur et l'iPhone sur le même Wi-Fi ; lancer
  `node scripts/serve-pages.mjs` sur l'ordinateur ; ouvrir dans Safari
  `http://<adresse IP de l'ordinateur>:4173/agenda/app/`. Les étapes 1 à 4 ci-dessus sont testables.
  Le service worker exige HTTPS : l'installation et le mode hors ligne ne sont **pas** testables ainsi.
- **Après ton accord de fusion** (test complet) :
  1. ouvrir `https://isma-sol12.github.io/agenda/app/` dans Safari ;
  2. Partager → « Sur l'écran d'accueil » → ouvrir Agendo depuis l'icône (plein écran, sans barre Safari) ;
  3. refaire les étapes 1 à 4 ;
  4. activer le **mode Avion**, fermer Agendo (balayer l'app), le rouvrir → l'app s'ouvre, la matière
     est là, on peut en ajouter une ;
  5. désactiver le mode Avion ; vérifier que l'ancienne app (`/agenda/`) fonctionne toujours, avec ses données.
