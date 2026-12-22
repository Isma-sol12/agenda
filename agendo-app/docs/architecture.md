# AGENDO — Phase 2 : architecture et modèle de données

> **État réel au lot 2** : ce document est le plan validé. Le code du lot 2 en diffère sur quelques
> points (noms de fichiers, tables, langues) ; ces écarts sont listés dans `docs/lot-2-validation.md` § 7.

**Version 2 (finale), en attente de validation.** Aucun fichier du dépôt n'a été créé ni modifié.

## Décisions validées
| | Décision | Où dans ce document |
|---|---|---|
| A | Sources dans `agendo-app/`, version compilée publiée dans `/app/` sur GitHub Pages. GitHub Pages n'est pas modifié pour l'instant. | §1.3 |
| B | Noms (fichiers, variables, fonctions, composants) **en anglais** ; commentaires et documentation technique **en français** | §1.4 |
| C | RGymCG : notes de période, notes annuelles et moyenne générale **au dixième** ; année organisée en **périodes d'enseignement**, **sans supposer qu'il y en a deux** | §3, §7 |
| D | GitHub Actions : tests à chaque **Pull Request** et avant toute intégration dans `main` | §10.1 |

## Contrôles demandés
| Exigence | Réponse | Où |
|---|---|---|
| Plusieurs périodes scolaires | ✅ Nouvelle entité `AcademicPeriod` : **nombre de périodes libre (≥ 1, sans plafond métier)**, avec dates et poids ; les notes y sont rattachées par identifiant, pas par un numéro fixe | §3.2, §5 |
| Règles de calcul configurables selon le profil | ✅ Schéma `GradingRules` dans le profil du canton, avec une surcharge possible par l'élève : pas, arrondis à **chaque niveau**, sens de l'arrondi, poids, disciplines comptées | §7.2 |
| Moteur indépendant de l'interface | ✅ `engine/` = fonctions pures, sans React, base de données ni navigateur ; règle ESLint **bloquante** en CI | §7.4 |
| Tests des cas limites d'arrondi | ✅ Tableau de tests obligatoire (tes 5 cas + moyennes calculées + arrondis intermédiaires) | §7.6 |
| Évolutif vers la synchronisation | ✅ UUID, `updatedAt`, `rev`, `deletedAt`, identifiant d'appareil, journal des suppressions, entités sans clé locale | §3.1, §5.3 |

⚠️ **Mode de vérification** : silgeneve.ch reste **inaccessible depuis mon environnement** (essai du 2 déc., aucune réponse). Les règles « au dixième » et « périodes d'enseignement » sont reprises **de ta lecture** du texte officiel et d'une recherche web concordante. Je ne les ai pas relues moi-même.

Conventions :
- ✅ **Vérifié** : constaté dans le dépôt (commit `5aef1ee`) ou dans une source citée.
- 💡 **Proposition** : choix de conception à valider.
- ⚠️ **À confirmer** : information manquante ou non vérifiée.

---

## 1. Architecture technique recommandée

### 1.1 Pile technique
| Brique | Rôle | Pourquoi |
|---|---|---|
| **React 18 + TypeScript (strict)** | Interface et typage | Les écrans validés sont très interactifs (grille, feuilles, formulaires). Le typage strict évite les deux bugs trouvés pendant l'audit : un champ manquant et une donnée non échappée. |
| **Vite** | Compilation, serveur de développement | Standard, rapide. Remplace les scripts d'assemblage actuels, qui sont hors du dépôt. |
| **vite-plugin-pwa (Workbox)** | Hors ligne, installation | Génère le service worker et le versionne **automatiquement**. Fini le `VERSION` à modifier à la main (problème T7 de l'audit). |
| **Dexie 4 (IndexedDB)** | Stockage local | Gère le volume, les photos et les index (par date, par matière), avec des transactions. Le localStorage est limité à environ 5 Mo et n'a pas de transactions. |
| **Zod** | Validation | Un seul schéma sert à la fois de **type** TypeScript et de **validateur** à l'exécution. |
| **Vitest + Testing Library + Playwright** | Tests | Vitest : tests unitaires (calculs, migrations). Playwright : parcours complets et mode hors ligne. Playwright est déjà installé dans l'environnement. |
| **CSS Modules + variables CSS** | Styles | Réutilise directement le CSS « Néon » des maquettes, sans réécrire le design et sans nouvelle syntaxe à apprendre (pas de Tailwind). |
| **react-router (mode hash)** | Navigation | Le mode hash marche sur GitHub Pages sans configuration serveur. |
| **Module de traduction interne (~120 lignes) + Intl** | Langues | Le moteur des maquettes fonctionne déjà ; une version typée suffit, sans dépendance lourde. |

Exclus pour l'instant, comme décidé : **Supabase** (comptes et serveur) et **Capacitor** (applications des stores).

### 1.2 Principes d'architecture 💡
1. **Organisation par fonctionnalité** (`features/devoirs`, `features/moyennes`…) plutôt que par type de fichier. Quand on demande à l'IA de modifier une fonctionnalité, tout ce qui la concerne est dans un seul dossier.
2. **Logique métier séparée de React** : `domain/` et `engine/` ne contiennent que des fonctions TypeScript simples, sans interface. Elles sont faciles à tester et réutilisables, par exemple avec Capacitor plus tard.
3. **Toute donnée qui entre dans l'app passe par Zod** : import, lien de partage, fichiers de profils, ancienne application.
4. **Aucun HTML construit à la main** : React échappe le texte automatiquement. `dangerouslySetInnerHTML` est interdit par une règle ESLint.
5. **Aucun texte en dur dans l'interface** : une règle ESLint (`react/jsx-no-literals`) l'interdit, et un test vérifie que les 6 langues ont les mêmes clés.

### 1.3 Emplacement et publication (décision A)
✅ **Vérifié dans le dépôt** : GitHub Pages publie la **branche `main` à la racine**. L'ancienne app est servie sur `/agenda/` et les maquettes sur `/agenda/agendo/`. Il n'y a pas de fichier `.nojekyll` : Jekyll traite donc le site, ce qui ignore les fichiers et dossiers dont le nom **commence par `_`**.

**Séparation sources / fichiers compilés**
| Dossier | Contenu | Modifié à la main ? | Publié ? |
|---|---|---|---|
| `agendo-app/` | **sources** (TypeScript, CSS, tests, configuration) | ✅ oui | non (servi comme fichiers bruts, inutilisables, mais sans danger) |
| `agendo-app/node_modules/`, `agendo-app/coverage/` | dépendances, rapports | ❌ | **ignorés par Git** (`agendo-app/.gitignore`) |
| `app/` | **version compilée uniquement** (`index.html`, `assets/`, `sw.js`, `manifest.webmanifest`) | ❌ **jamais** : régénérée par `npm run build` | ✅ `isma-sol12.github.io/agenda/app/` |

**Configuration nécessaire** (vérifiée sur la documentation de Vite, rien n'est encore créé) :
```ts
// agendo-app/vite.config.ts (prévu)
export default defineConfig({
  base: "/agenda/app/",          // chemin public sur GitHub Pages
  build: {
    outDir: "../app",            // dépôt du build hors du dossier source
    emptyOutDir: true,           // obligatoire quand outDir est hors du projet
  },
});
```
- Le service worker d'Agendo aura la portée `/agenda/app/` : plus précise que l'ancien `/agenda/sw.js`, elle prend la priorité pour les pages d'Agendo.
- Vite nomme ses fichiers `assets/…`, sans `_` au début : **Jekyll n'est pas gênant**. Pour éviter toute surprise, un fichier `app/.nojekyll` sera généré automatiquement par le build. Il ne concerne que `app/`, pas le reste du site.
- Un fichier `app/README.txt`, généré lui aussi, indiquera : « Dossier compilé. Ne pas modifier : voir agendo-app/ ».
- **Contrôle en CI** : la CI recompile et vérifie que `app/` correspond exactement aux sources (`git diff --exit-code app/`). Un `app/` modifié à la main ou oublié bloque l'intégration.
- **Aucun changement des réglages GitHub Pages** n'est nécessaire. Le passage à une publication via GitHub Actions (sans commiter `app/`) reste possible plus tard : c'est une décision séparée.
- ⚠️ ✅ **Point vérifié** : le service worker de l'ancienne app (`/agenda/sw.js`) couvre **tout `/agenda/`**, donc aussi `/agenda/app/`. Le service worker d'Agendo, enregistré sur `/agenda/app/`, est plus précis et prend la priorité pour ses propres pages. En revanche, l'ancien service worker continuera de mettre en cache certains fichiers d'Agendo. C'est sans danger, mais il faut le savoir.

### 1.4 Langue du code (décision B)
- **En anglais** : noms de fichiers, dossiers, variables, fonctions, types, composants, clés de base de données, messages de commit techniques.
- **En français** : commentaires, documentation technique (`agendo-app/docs/`), descriptions des Pull Requests.
- **Textes de l'interface** : uniquement dans `src/i18n/locales/*.json` (§8).
- **Les fichiers JSON de profils et de langues** gardent leurs clés actuelles, qui sont en français (`notes`, `arrondiMatiere`…). Un **adaptateur** dans `profiles/loader.ts`, validé par Zod, les convertit en types anglais. Pourquoi : ces fichiers ont été vérifiés un par un avec toi, et les renommer risquerait d'introduire une erreur.

---

## 2. Arborescence complète 💡

```
agendo-app/
├─ index.html                   ← page unique (CSP stricte, voir §6.6)
├─ package.json · tsconfig.json · vite.config.ts · vitest.config.ts · eslint.config.js
├─ public/
│  ├─ icons/                    ← icônes PWA (logo B)
│  └─ fonts/outfit/             ← police hébergée localement (licence OFL)
├─ src/
│  ├─ main.tsx                  ← point d'entrée
│  ├─ app/                      ← assemblage de l'app
│  │  ├─ App.tsx · router.tsx · providers.tsx
│  │  ├─ AppShell.tsx           ← barre d'onglets + zone de contenu
│  │  └─ ErrorBoundary.tsx
│  ├─ pages/                    ← un fichier par écran (minces : assemblent des composants)
│  │  ├─ TodayPage.tsx · SchedulePage.tsx · HomeworkPage.tsx
│  │  ├─ GradesPage.tsx · SubjectsPage.tsx · SubjectDetailPage.tsx
│  │  ├─ SettingsPage.tsx
│  │  └─ onboarding/OnboardingFlow.tsx (+ une étape par fichier)
│  ├─ features/                 ← fonctionnalités métier (composants + hooks + logique)
│  │  ├─ today/       (résumé, carte héros, conseil, programme, à faire…)
│  │  ├─ schedule/    (vues jour/semaine, cours, exceptions, semaine A/B, plages, vacances)
│  │  ├─ homework/    (liste, ajout rapide, filtres)
│  │  ├─ assessments/ (évaluations, chapitres à réviser)
│  │  ├─ grades/      (moyennes, objectif, simulateur, graphique)
│  │  ├─ subjects/    (grille, page matière, édition couleur/icône)
│  │  ├─ absences/    (v1.1)
│  │  ├─ onboarding/
│  │  ├─ backup/      (export, import, restauration, réinitialisation)
│  │  └─ settings/    (thème, langue, profil)
│  ├─ domain/                   ← modèle de données (sans React)
│  │  ├─ schemas/               ← schémas Zod = source unique des types
│  │  │  ├─ common.ts (Id, LocalDate, LocalTime, Timestamp, Color, Icon…)
│  │  │  ├─ student.ts · school.ts · subject.ts · teacher.ts · course.ts
│  │  │  ├─ homework.ts · assessment.ts · grade.ts · absence.ts
│  │  │  ├─ goal.ts · settings.ts · holiday.ts · backup.ts
│  │  │  ├─ academic.ts (années, périodes) · grading.ts (GradingRules)
│  │  ├─ ids.ts                 ← création d'identifiants
│  │  └─ dates.ts               ← dates locales, semaines A/B, vacances
│  ├─ engine/                   ← moteurs de calcul purs
│  │  └─ grades/
│  │     ├─ fixed.ts            ← arithmétique en entiers (centièmes)
│  │     ├─ rounding.ts         ← arrondis réglementaires
│  │     ├─ averages.ts         ← période, année, générale
│  │     ├─ target.ts           ← note visée
│  │     ├─ simulator.ts
│  │     └─ rules.ts            ← règles lues depuis le profil canton
│  ├─ db/                       ← stockage local
│  │  ├─ database.ts            ← schéma Dexie et versions
│  │  ├─ migrations/            ← une migration par version
│  │  └─ repositories/          ← lecture/écriture par entité (seul accès à Dexie)
│  ├─ services/
│  │  ├─ backup/                ← export, import, instantané avant restauration
│  │  ├─ legacy/                ← import de l'ancienne app « agenda-chavanne »
│  │  ├─ clock.ts               ← heure courante (simulable dans les tests)
│  │  └─ storage-health.ts      ← quota, stockage persistant
│  ├─ i18n/
│  │  ├─ index.ts · useT.ts · format.ts (Intl)
│  │  └─ locales/ fr.json en.json de.json it.json es.json pt.json
│  ├─ profiles/
│  │  ├─ loader.ts              ← résolution canton → type → établissement
│  │  └─ data/                  ← copie des fichiers validés de agendo/profils/
│  │     ├─ cantons/ geneve.json suisse.json
│  │     ├─ school-types/ geneve-college.json …
│  │     └─ schools/ andre-chavanne.json … (16)
│  ├─ ui/                       ← design system Néon (voir §9)
│  │  ├─ tokens.css · global.css · themes.css
│  │  └─ components/ Card, Button, TabBar, SubjectDot, Sheet, Modal, …
│  └─ utils/                    ← petits outils génériques (assert, sort, …)
└─ tests/
   ├─ fixtures/                 ← jeux de données (dont anciennes sauvegardes)
   ├─ e2e/                      ← Playwright (parcours, hors ligne)
   └─ setup.ts
```

Les tests unitaires sont placés **à côté du fichier testé** (`averages.test.ts`). Pourquoi : quand l'IA modifie un fichier, le test correspondant est juste à côté.

---

## 3. Modèle de données détaillé

### 3.1 Conventions communes 💡
| Élément | Choix | Pourquoi |
|---|---|---|
| **Identifiant** | `string` UUID v4 (`crypto.randomUUID()`) | Unique sur tous les appareils, sans serveur : c'est indispensable pour la future synchronisation. L'ancien format (`Date.now() + aléatoire`) n'est pas garanti unique. |
| **Date scolaire** | `LocalDate` = `"AAAA-MM-JJ"` | Un devoir est « pour le 4 décembre » quel que soit le fuseau horaire. Un objet `Date` décalerait les jours. |
| **Heure de cours** | `LocalTime` = `"HH:mm"` | Même raison. |
| **Horodatage** | `Timestamp` = ISO 8601 UTC (`"2026-12-02T14:05:00.000Z"`) | Sert à savoir quelle modification est la plus récente lors d'une synchronisation. |
| **Note / coefficient** | **entier en centièmes** (`450` = 4,5) | Aucun nombre à virgule n'est stocké : le calcul est exact (voir §7). |
| **Couleur** | `#RRGGBB` uniquement | Empêche l'injection de code par une couleur (faille S1). |
| **Champs de suivi** sur chaque entité synchronisable | `createdAt`, `updatedAt`, `deletedAt?`, `rev` (entier), `updatedBy` (identifiant de l'appareil) | Avec la **suppression douce** (`deletedAt`), une suppression peut se propager à un autre appareil. `rev` et `updatedBy` servent à départager deux modifications. |
| **Relations** | toujours par **UUID**, jamais par position ou numéro | Une liste synchronisée peut changer d'ordre ; un identifiant ne change jamais. |
| **Clé d'un élément proposé** | `catalogKey?: string` (ex. `"maths"`) | Le nom d'une matière proposée est traduit ; un nom personnalisé (`customName`) ne l'est jamais. Règle validée. |

```ts
// domain/schemas/common.ts (extrait de principe)
type Id = string;                 // UUID v4
type LocalDate = string;          // "2026-12-04"
type LocalTime = string;          // "10:10"
type Timestamp = string;          // ISO UTC
type Centi = number;              // entier ≥ 0, ex. 450 = 4,5
interface SyncMeta { id: Id; createdAt: Timestamp; updatedAt: Timestamp; deletedAt?: Timestamp; rev: number; }
```

### 3.2 Entités
Légende : **obligatoire** / *facultatif*.

**StudentProfile** (un seul enregistrement)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| firstName | string (1–30) | **oblig.** |
| cantonId | `"geneve" \| "suisse" \| "other"` | **oblig.** |
| schoolTypeId | `"college" \| "ecg" \| "commerce" \| "other"` | **oblig.** |
| schoolId | string (id d'un fichier `schools/`) | *facult.* (absent = « pas dans la liste ») |
| customSchoolName | string (1–60) | *facult.* (obligatoire si `schoolId` est absent) |
| year | 1 \| 2 \| 3 \| 4 | **oblig.** |
| schoolYear | `"2026-2027"` | **oblig.** |
| onboardingDoneAt | Timestamp | *facult.* |

**School** (établissement) : ✅ **pas stocké dans la base**. Il est lu depuis `profiles/data/schools/*.json`. Seules les **périodes modifiées par l'élève** sont stockées :
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| schoolId | string \| `"custom"` | **oblig.** |
| periods | `{ name: "H1", start: LocalTime, end: LocalTime }[]` | **oblig.** |
| confirmedByUser | boolean | **oblig.** |

**Subject** (matière)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| catalogKey | string (ex. `"maths"`) | *facult.* (absent = matière créée par l'élève) |
| customName | string (1–40) | *facult.* (obligatoire si `catalogKey` est absent) |
| color | Color | **oblig.** |
| icon | 1 émoji (1 graphème) | **oblig.** |
| teacherId | Id → Teacher | *facult.* |
| room | string (≤ 20) | *facult.* |
| countsInGeneralAverage | boolean | **oblig.** (par défaut `true`, ⚠️ voir §7) |
| archived | boolean | **oblig.** |

**Teacher** (enseignant)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| displayName | string (1–40), ex. « M. Rossi » | **oblig.** |
| email | string | *facult.* — 💡 **non prévu dans le MVP** (donnée d'un tiers, inutile au quotidien) |

**Course** (créneau répété de l'horaire)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| subjectId | Id → Subject | **oblig.** |
| weekday | 1–5 | **oblig.** |
| start / end | LocalTime | **oblig.** |
| periodNames | string[] (ex. `["H3","H4"]`) | *facult.* |
| week | `"AB" \| "A" \| "B"` | **oblig.** |
| room / teacherId | — | *facult.* (sinon ceux de la matière) |
| validFrom / validTo | LocalDate | *facult.* (changement d'horaire en cours d'année) |
| source | `"manual" \| "import" \| "share"` + `sourceLabel?` (ex. « Léa ») | **oblig.** (pour « retirer ce qui vient de Léa ») |

**CourseOccurrenceChange** (exception pour un jour précis)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| courseId | Id → Course | **oblig.** |
| date | LocalDate | **oblig.** |
| kind | `"cancelled" \| "moved"` | **oblig.** |
| newRoom / newStart / newEnd | — | *facult.* |

**Homework** (devoir)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| subjectId | Id → Subject | **oblig.** |
| text | string (1–500) | **oblig.** |
| dueDate | LocalDate | **oblig.** |
| priority | 1 \| 2 \| 3 | **oblig.** (par défaut 2) |
| doneAt | Timestamp | *facult.* (absent = à faire) |
| courseId | Id → Course | *facult.* |

**Assessment** (évaluation)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| subjectId | Id → Subject | **oblig.** |
| kind | `"test" \| "recitation" \| "oral" \| "other"` | **oblig.** |
| title | string (≤ 100) | *facult.* |
| date | LocalDate | **oblig.** |
| weight | Centi (ex. 200 = ×2) | **oblig.** |
| revisionItems | `{ id, label, doneAt? }[]` | **oblig.** (peut être vide) |
| reminders | `{ daysBefore: number, time: LocalTime }[]` | *facult.* |

**AcademicYear** (année scolaire)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| label | string, ex. `"2026-2027"` | **oblig.** |
| start / end | LocalDate | **oblig.** |
| isCurrent | boolean (une seule à la fois) | **oblig.** |

**AcademicPeriod** (période d'enseignement) : **nouvelle entité, nombre libre** (décision C)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| yearId | Id → AcademicYear | **oblig.** |
| order | entier 1..n | **oblig.** (ordre d'affichage, pas une identité) |
| label | string (ex. « 1re période », « Semestre 1 ») | *facult.* (sinon libellé traduit généré) |
| start / end | LocalDate (sans chevauchement entre périodes de la même année) | **oblig.** |
| weight | Centi (par défaut 100) | **oblig.** (poids de la période dans la note annuelle) |

Le **profil du canton** propose un modèle de périodes : nombre, dates types et poids (**⚠️ à confirmer pour Genève**). **Le nombre de périodes est libre (au moins 1, sans maximum métier)** ; seule une borne technique de sécurité contre les fichiers malveillants (par ex. 100) s'applique à l'import. Rien dans le code ne suppose qu'il y en a deux.

**Grade** (note), séparée de l'évaluation 💡
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| subjectId | Id → Subject | **oblig.** |
| assessmentId | Id → Assessment | *facult.* (une note peut exister sans évaluation prévue) |
| value | Centi (100–600, multiple du pas du profil) | **oblig.** |
| weight | Centi | **oblig.** |
| date | LocalDate | **oblig.** |
| periodId | Id → AcademicPeriod | **oblig.** (proposé d'après la date, modifiable) |
| label | string | *facult.* |

*Pourquoi séparer note et évaluation ?* Dans l'ancienne app, la note était un champ de l'évaluation. La séparer permet de saisir une note sans évaluation planifiée (« + Note » dans Moyennes), et de garder l'historique propre.

**Absence**
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| kind | `"absence" \| "late"` | **oblig.** |
| date | LocalDate | **oblig.** |
| courseId | Id → Course | *facult.* (absent = toute la journée, détaillée en cours) |
| subjectId | Id → Subject | **oblig.** (garde le lien même si l'horaire change) |
| periods | number (absence) / minutes (retard) | **oblig.** |
| reason | `"illness" \| "appointment" \| "other"` | *facult.* |
| justified | boolean | **oblig.** |
| note | string (≤ 200) | *facult.* |
| attachmentIds | Id[] → Attachment | *facult.* |

**Attachment** (photo de justificatif, v1.1) : `id`, `ownerId`, `mime` (`image/jpeg` ou `image/webp`), `blob` (redimensionnée à environ 1600 px, sans données EXIF), `createdAt`.

**Goal** (objectif)
| Champ | Type | |
|---|---|---|
| id | Id | **oblig.** |
| scope | `"general" \| "subject"` | **oblig.** |
| subjectId | Id | *facult.* (obligatoire si `scope = "subject"`) |
| target | Centi (multiple de l'arrondi, ex. 500) | **oblig.** |
| schoolYear | string | **oblig.** |

**Settings** : clé/valeur, un seul enregistrement
| Champ | Type |
|---|---|
| language | `"fr" \| "en" \| "de" \| "it" \| "es" \| "pt"` |
| theme | `"light" \| "dark" \| "auto"` |
| gradingRulesOverride | surcharges partielles des `GradingRules` du canton (§7.2) ; *facult.* |
| deviceId | Id (créé à l'installation, pour la synchronisation future) |
| weekAReference | LocalDate *facult.* (un lundi de semaine A) |
| absenceLimits | `{ total?, perSubjectPercent?, alertAt: 80, countOnlyUnjustified }` |
| notifications | préférences (v1.2) |
| lastBackupAt | Timestamp *facult.* |

**Holiday** (vacances) : `id`, `label`, `start`, `end` (LocalDate, inclusives), `source` (`"profile" \| "manual"`).

---

## 4. Relations entre les entités

```
StudentProfile ─┬─(schoolId)──▶ School [fichier JSON]
                └─(cantonId/schoolTypeId)──▶ règles canton + catalogue de matières [fichiers JSON]

AcademicYear 1 ──── 1..n AcademicPeriod 1 ──── * Grade

Teacher 1 ──── * Subject 1 ─┬── * Course 1 ──── * CourseOccurrenceChange
                            ├── * Homework  (──▶ Course, facultatif)
                            ├── * Assessment 1 ── 0..1 Grade
                            ├── * Grade
                            ├── * Absence ──── * Attachment
                            └── 0..1 Goal(scope=subject)
Goal(scope=general) · Settings · Holiday : globaux
```

Règles d'intégrité 💡 :
- On ne supprime jamais une matière qui a des données. On l'**archive** (`archived`), et elle disparaît des listes.
- La suppression d'un cours supprime ses exceptions, dans une même transaction.
- Les références sont vérifiées à l'import : une note qui pointe vers une matière inconnue fait refuser l'import, avec un message clair.

---

## 5. Schéma de stockage Dexie 💡

```ts
// db/database.ts
db.version(1).stores({
  meta:          "key",                                  // schemaVersion, deviceId, installedAt
  profile:       "id",
  schoolPeriods: "id, schoolId",
  subjects:      "id, catalogKey, updatedAt",
  teachers:      "id, updatedAt",
  courses:       "id, subjectId, weekday, updatedAt",
  courseChanges: "id, courseId, date, [courseId+date]",
  homework:      "id, subjectId, dueDate, updatedAt",
  assessments:   "id, subjectId, date, updatedAt",
  years:         "id, isCurrentKey",                      // isCurrentKey : 1 ou 0 (pas de booléen indexable)
  periods:       "id, yearId, [yearId+order]",
  grades:        "id, subjectId, assessmentId, periodId, [subjectId+periodId], updatedAt",
  tombstones:    "id, table, deletedAt",                  // journal des suppressions définitives (sync future)
  absences:      "id, date, subjectId, kind, updatedAt",
  attachments:   "id, ownerId",
  goals:         "id, scope, subjectId",
  holidays:      "id, start",
  settings:      "key",
});
```
✅ Point technique vérifié : IndexedDB **ne peut pas indexer les booléens**. Le statut « fait » est donc stocké en `doneAt` (date ou absent) et filtré en mémoire. Le volume (quelques centaines de devoirs par an) le permet sans problème.

### 5.1 Migrations
- Chaque changement de structure = une nouvelle `db.version(n)` avec une fonction `upgrade()`. **On ne modifie jamais une version déjà publiée.**
- Chaque migration a un **test** : une base de la version n-1 (jeu de données dans `tests/fixtures/`) est migrée, puis validée par les schémas Zod de la version n.
- Le format des **sauvegardes** a son propre numéro (`formatVersion`). L'import fait passer un ancien fichier par les migrations successives.
- **Versions publiées (mise à jour, étape 3.3)** :
  - base : **1** (lot 2), **2** (étape 3.3, compléments : mêmes tables, aucune transformation ; elle marque
    l'arrivée de champs qu'une ancienne version ne connaît pas, qui ouvre alors le mode secours
    « version plus récente » au lieu de mettre ces données en quarantaine). Une copie de sécurité prise
    avant une version qui ne transforme rien reste restaurable (`snapshotRestorable`) ;
  - sauvegardes : **1** (lot 2 à 3.3), **2** (cours déplacé vers un autre jour `newDate`, corrections A/B
    datées `weekLetterCorrections`). Migration 1 → 2 stricte : un fichier « 1 » contenant un champ du
    format 2 est refusé. Un fichier d'un format plus récent est refusé avec un message explicite.

### 5.2 Accès
Seuls les fichiers `db/repositories/*` parlent à Dexie. Chaque écriture :
1. valide l'objet avec Zod ;
2. met à jour `updatedAt` et `rev` ;
3. écrit dans une transaction.

Pourquoi : un seul endroit à sécuriser, et la synchronisation pourra être ajoutée plus tard à cet endroit précis.

### 5.3 Préparation de la synchronisation (sans la construire)
- Chaque enregistrement porte `id` (UUID), `updatedAt`, `rev`, `updatedBy` et `deletedAt`. Une suppression est d'abord **douce** ; le nettoyage définitif écrit une entrée dans `tombstones`.
- **Aucun identifiant n'est généré par la base** (pas d'auto-incrément) : deux appareils ne peuvent pas produire le même identifiant.
- Les repositories exposent `changesSince(timestamp)`, qui renvoie les enregistrements modifiés ou supprimés depuis une date. C'est l'interface qu'un futur service (Supabase ou autre) utiliserait. Elle est **testée dès le MVP**, mais aucun serveur n'est branché.
- Règle de conflit prévue : « la dernière modification gagne », par enregistrement (`updatedAt`, puis `updatedBy` pour départager). Elle est **documentée maintenant, implémentée plus tard**.

---

## 6. Stratégie de validation Zod et sécurité

### 6.1 Où valider
| Entrée | Validation |
|---|---|
| Fichier de sauvegarde importé | schéma complet + références + limites |
| Lien ou QR de partage d'horaire (v1.1) | schéma réduit (cours, matières, périodes) |
| Ancienne app (`agenda-chavanne`) | schéma « ancien format », puis conversion |
| Fichiers de profils et de langues | **au moment des tests** (CI) : un fichier invalide ne peut pas être publié |
| Formulaires | mêmes schémas (messages d'erreur traduits) |
| Lecture de la base | 💡 validation légère au démarrage ; un enregistrement invalide est mis de côté au lieu de faire planter l'app |

### 6.2 Règles des schémas
- Objets `.strict()` : un champ inconnu est refusé, pas silencieusement gardé.
- Longueurs maximales sur tous les textes.
- `Color` = `^#[0-9A-Fa-f]{6}$`.
- `Icon` = exactement **1 graphème**, vérifié avec `Intl.Segmenter` et la propriété Unicode « Extended_Pictographic ». Cela ferme la faille S1 de l'audit.
- Dates : format **et** validité réelle (pas de 31 février). Heures : `fin > début`.
- Notes : dans les bornes du profil et sur le pas autorisé.
- Énumérations fermées (`kind`, `week`…).

### 6.3 Import JSON : déroulé
1. Taille maximale de **5 Mo**, sinon refus.
2. `JSON.parse` dans un `try`.
3. Détection du format : Agendo, ancienne app, ou inconnu (refus).
4. Migrations, puis validation Zod.
5. **Aperçu** : nombre de matières, cours, notes…
6. **Instantané automatique** des données actuelles, gardé localement (les 3 derniers).
7. Remplacement dans **une seule transaction** : soit tout passe, soit rien ne change.

Jamais de `eval`, jamais de HTML à partir des données.

### 6.4 Gestion des erreurs
- Une `ErrorBoundary` par page : une erreur sur un écran n'empêche pas d'utiliser les autres.
- **Mode secours** : si la base est illisible au démarrage, un écran propose de « Télécharger les données brutes » puis « Réinitialiser ». C'est la correction du problème T1 de l'audit.
- Quota plein ou stockage refusé : message clair et invitation à exporter.
- `navigator.storage.persist()` est demandé après l'onboarding (fait depuis l'étape 3.1).

### 6.5 Sauvegarde et restauration
- Export : un fichier `agendo-AAAA-MM-JJ.json` (`formatVersion`, `exportedAt`, toutes les tables). Les photos sont exclues par défaut ; une option permet un export complet en `.zip` (v1.1).
- Rappel d'export après 30 jours (le principe de l'ancienne app est conservé) : fait depuis l'étape 3.2 (bandeau en haut des onglets ; écran Réglages → Sauvegarde).
- Restauration = import (§6.3).

### 6.6 Protection des données (élèves mineurs)
- **Tout reste sur l'appareil.** Aucun compte, aucune statistique d'usage, aucun service tiers.
- **Police hébergée localement** : aucune requête vers Google (problème S4 de l'audit).
- **CSP** (politique de sécurité du contenu) dans `index.html` : `default-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'`. Aucun script externe n'est autorisé.
- Liens de partage : **aucune donnée personnelle par défaut**. Le prénom est facultatif ; jamais de notes ni d'absences.
- Photos : redimensionnées et **sans métadonnées EXIF**, qui peuvent contenir le lieu de la prise de vue.
- « Réinitialiser » efface toute la base IndexedDB et les caches.
- L'export est en clair, et l'interface le signale. 💡 Un export chiffré par mot de passe pourrait venir plus tard.
- 💡 Une page « Confidentialité » sera à rédiger avant le lancement public.

---

## 7. Moteur de calcul des moyennes

### 7.0 Mise à jour (décision C)
| Règle | Statut |
|---|---|
| Notes de période **au dixième** | ✅ confirmé par ta lecture du RGymCG |
| Notes annuelles **au dixième** | ✅ confirmé par ta lecture du RGymCG |
| Moyenne générale **au dixième** | ✅ confirmé par ta lecture du RGymCG |
| Année organisée en **périodes d'enseignement** (nombre non supposé) | ✅ confirmé ; le modèle accepte de 1 à 6 périodes (§3.2) |
| Calcul de la note de période à partir des notes de tests | ⚠️ **encore à vérifier** (directives complémentaires) |
| **Arrondis intermédiaires** (une moyenne de tests est-elle arrondie avant de donner la note de période ?) et **sens** de l'arrondi à la moitié | ⚠️ **encore à vérifier** |
| Disciplines comptées dans la moyenne générale | ⚠️ **encore à vérifier** |
| Nombre et dates des périodes à Genève | ⚠️ **encore à vérifier** (le fichier `geneve.json` indique 2 : c'est traité comme une valeur par défaut modifiable, pas comme une règle) |

Tant que les ⚠️ ne sont pas levés, ces valeurs restent marquées **« à confirmer »** dans `geneve.json`, et l'app peut le signaler discrètement dans les réglages. Le tableau ci-dessous garde l'historique de la première version.

### 7.1 Règles genevoises : état de vérification (version 1, historique)
| Règle | Fichier `profils/geneve.json` | Source officielle |
|---|---|---|
| Notes de 1 à 6, suffisant 4,0 | ✅ `min 1, max 6, suffisant 4` | ⚠️ non relu dans le texte officiel |
| Notes de tests au demi-point | ✅ `pas 0.5` | ⚠️ non trouvé dans le règlement (probablement une pratique des enseignants) |
| Note de période au dixième | ✅ `arrondiMatiere 0.1` | ✅ partiellement : selon une recherche, le RGymCG (C 1 10.71) prévoit que « les notes de période sont établies au dixième » |
| Note annuelle = moyenne arithmétique des notes de période, au dixième | ✅ `arrondiAnnuelle 0.1`, poids `[1, 1]` | ✅ partiellement (même source) |
| Moyenne générale = moyenne arithmétique des notes annuelles, au dixième | ✅ `generaleDepuis "arrondies"`, `arrondiGenerale 0.1` | ✅ partiellement (même source) |
| **2 périodes (semestres)** | ✅ `semestres 2` | ⚠️ **À confirmer** : d'après la recherche, le RGymCG parle de « périodes », et le mot « semestre » apparaît dans un autre règlement (celui du Collège pour adultes, C 1 10.72). |
| Calcul de la note de période à partir des tests (moyenne pondérée ?) | — | ⚠️ **Non trouvé.** C'est la pratique supposée. |
| Arrondi d'une valeur pile au milieu (4,25 → 4,3) | — | ⚠️ **À confirmer** (« au dixième » ne dit pas le sens). Tes cas de test supposent l'arrondi **vers le haut**. |
| Disciplines comptées dans la moyenne générale (éducation physique ? options ?) | — | ⚠️ **À confirmer.** |
| Conditions de promotion | — | hors MVP |

Le texte officiel (silgeneve.ch) est **inaccessible depuis mon environnement**. Je n'ai pu le confirmer que par une recherche web. **Avant d'implémenter le moteur, il faut relire les articles exacts du RGymCG** (ou que tu me les copies) pour les quatre points ⚠️. Sources trouvées : [texte en vigueur sur SILGENEVE](https://silgeneve.ch/legis/program/books/rsg/htm/rsg_c1_10p71.htm), [LexFind](https://www.lexfind.ch/tolv/175820/fr), [mémento élèves du secondaire II](https://edu.ge.ch/secondaire2/system/files/2023-10/Me%CC%81mento_permanent_23-24_e%CC%81le%CC%80ves_0.pdf).

**Conséquence pour la conception 💡** : aucune de ces règles n'est écrite en dur dans le code. Le moteur lit toutes les règles dans le profil du canton : nombre de périodes, poids, pas, arrondis, sens de l'arrondi, base de la moyenne générale, disciplines comptées. Corriger une règle revient à modifier un fichier JSON et ses tests.

### 7.2 Règles configurables : `GradingRules`
Le profil du canton contient un objet `GradingRules`, validé par Zod. L'élève peut en surcharger une partie dans les réglages. Le moteur ne reçoit **que cet objet** et ne connaît pas « Genève ».
```ts
// domain/schemas/grading.ts (prévu)
interface GradingRules {
  scale: { min: Centi; max: Centi; step: Centi; passing: Centi };   // ex. 100, 600, 50, 400
  periods: { defaultCount: number; weights: "equal" | Centi[] };     // ≥ 1, sans plafond métier
  rounding: {
    test:    RoundingStep;   // note d'un test (ex. demi-point = 50) ou "none"
    period:  RoundingStep;   // note de période : 10 (dixième) à Genève
    annual:  RoundingStep;   // note annuelle : 10
    general: RoundingStep;   // moyenne générale : 10
    mode: "halfUp" | "halfEven" | "down" | "up";   // ⚠️ à confirmer ; défaut "halfUp"
  };
  aggregation: {
    periodFrom:  "weightedTests";               // pondération par coefficient
    annualFrom:  "roundedPeriods" | "exactPeriods";
    generalFrom: "roundedAnnuals" | "exactAnnuals";   // Genève : "roundedAnnuals"
  };
  includeInGeneral: { default: boolean; excludedCatalogKeys: string[] };   // ⚠️ à confirmer
  status: { verified: string[]; toConfirm: string[] };  // traçabilité des règles vérifiées
}
type RoundingStep = Centi | "none";   // 10 = dixième, 50 = demi-point
```
Chaque arrondi intermédiaire est **un réglage explicite**. Changer une directive revient à modifier le JSON et ses tests, sans toucher au code.

### 7.2 bis Règles officielles et préférences de l'élève (ajustement validé)
Deux objets distincts, jamais fusionnés en stockage :
| | `OfficialGradingRules` | `StudentGradingPreferences` |
|---|---|---|
| Origine | fichier de profil du canton (lecture seule, versionné, avec `source` et `verifiedAt`) | réglages de l'élève |
| Contenu | échelle, pas, arrondis à chaque niveau, sens de l'arrondi, agrégation, disciplines comptées | objectif(s), affichage (exacte + arrondie), périodes personnalisées **uniquement** si l'élève n'a pas de profil officiel (« Autre ») |
| Modifiable dans les réglages | **non** (affichage seul, avec la source) | oui |
| Stockage | non stocké : relu depuis le profil à chaque démarrage | table `settings` |

- Pour un élève avec un profil officiel (ex. Genève), le moteur reçoit **toujours** les règles officielles ; aucune préférence ne peut les écraser (le type TypeScript ne le permet pas, et un test le vérifie).
- Pour « Autre pays / Autre école », l'élève définit ses propres règles, stockées comme `customGradingRules`, clairement étiquetées « réglages personnels ».
- Changer de profil officiel ne passe que par « École » (avec confirmation), jamais par un réglage de note.

### 7.3 Représentation numérique 💡
- Notes et coefficients sont **des entiers en centièmes** (4,5 → 450 ; ×0,5 → 50).
- Une moyenne est une **fraction exacte** `{ num, den }` en entiers. Les valeurs maximales (environ 600 × 1 000 × 200 notes) restent loin de la limite des entiers sûrs de JavaScript (9 × 10¹⁵).
- **Arrondi au dixième, vers le haut à la moitié, sans aucune virgule** :
  `dixièmes = floor((2·num + 10·den) / (20·den))` pour une valeur en centièmes `num/den`. Le résultat est un entier exact, par exemple 44 = 4,4.
- Le sens de l'arrondi (`"halfUp"`, `"halfEven"`…) est lu dans le profil.

Pourquoi : c'est la seule façon de **garantir** que 4,45 donne 4,5, comme tu l'as demandé. Une marge de type `1e-9` corrige la plupart des cas, mais ne le garantit pas.

### 7.4 Indépendance du moteur
- `src/engine/**` **n'importe rien** de `react`, `dexie`, `src/db`, `src/ui`, `src/features`, ni d'API du navigateur (`window`, `Date.now`…). L'heure courante est passée en paramètre.
- C'est imposé par une règle ESLint `no-restricted-imports` (et `boundaries`), **bloquante dans la CI** (§10.1).
- Le moteur reçoit des données simples (`{ value, weight, periodId }[]` + `GradingRules`) et renvoie des données simples. Il est donc réutilisable tel quel dans un service web, une app Capacitor ou un test.
- Toutes les fonctions sont **pures** : mêmes entrées, même résultat, sans effet de bord.

### 7.5 Fonctions (pures, sans React)
```ts
periodAverage(grades, rules)            → { exact: Fraction, rounded: Centi } | null
annualAverage(periods[], rules)         → idem (pondération des périodes, arrondies ou exactes selon rules)
generalAverage(annual[], rules)         → idem (selon rules.aggregation.generalFrom)
requiredGrade(current, nextWeight, target, rules)
     → { status: "already" | "reachable" | "impossible", grade?: Centi }
simulate(current, hypotheticalGrades[], rules) → nouvelles moyennes
```
- **Note visée et simulateur** : au lieu d'inverser la formule, ce qui crée des erreurs d'arrondi, on **essaie chaque note autorisée** (1, 1,5 … 6, soit 11 valeurs) avec le **même** moteur de calcul. On retient la plus petite qui atteint l'objectif. C'est simple, exact et cohérent par construction.
- Une moyenne sans aucune note vaut `null`, jamais 0.
- L'objectif est comparé à la valeur **arrondie**, celle du bulletin.

### 7.6 Tests obligatoires du moteur
| Catégorie | Cas (valeur exacte → arrondi au dixième, mode `halfUp`) |
|---|---|
| Tes cas | **4,25 → 4,3 · 4,45 → 4,5 · 4,95 → 5,0 · 3,95 → 4,0 · 5,05 → 5,1** |
| Moyennes calculées (pièges de la virgule flottante) | (4,1 + 4,0)/2 → 4,1 · (5,0 + 5,1)/2 → 5,1 · (4,5 + 4,4)/2 → 4,5 · (3,9 + 4,0)/2 → 4,0 |
| Juste sous ou sur la limite | 4,2499… (fraction 17/4 − ε) → 4,2 · 4,2500 → 4,3 · 3,9499 → 3,9 |
| Bornes | une seule note 6 → 6,0 · tout à 1 → 1,0 · aucune note → `null` |
| Coefficients | ×0,5 · ×1 · ×2 · ×3 mélangés ; coefficient 0 refusé |
| Arrondis intermédiaires | même jeu de notes avec `annualFrom = "roundedPeriods"` puis `"exactPeriods"` : les deux résultats attendus sont documentés |
| Nombre de périodes | 1, 2, 3, 6 et 12 périodes ; poids égaux et inégaux ; une période sans note |
| Modes d'arrondi | `halfUp` et `halfEven` sur 4,25 et 4,35 (4,3/4,2 et 4,4/4,4) |
| Note visée / simulateur | objectif déjà atteint, atteignable, impossible ; résultat toujours vérifié par recalcul |
| Propriétés (tests aléatoires, fast-check) | la moyenne arrondie reste entre la note min et la note max ; ajouter une note égale à la moyenne ne la change pas ; même résultat quel que soit l'ordre des notes |

La couverture de `src/engine/` doit atteindre **100 %** des lignes et des branches : c'est un seuil bloquant en CI.

**La couverture ne suffit pas** (ajustement validé) : une ligne exécutée n'est pas une ligne juste. En plus des 100 % :
- **tests de propriétés** (fast-check, au moins 1 000 tirages par propriété, graine affichée en cas d'échec) : bornes, ordre indifférent, monotonie (une meilleure note ne fait jamais baisser la moyenne), idempotence de l'arrondi, cohérence de la note visée (recalcul) ;
- **oracle indépendant** : une seconde implémentation simple en `BigInt` sert de référence dans les tests de propriétés ;
- **table de cas limites** versionnée (fichier de fixtures), complétée à chaque bug trouvé ;
- éventuellement des tests de mutation (Stryker) avant la version publique.
- Coefficients ×0,5, ×1, ×2, ×3, une seule note, aucune note.
- Exemples validés pendant les maquettes : 5 (×2) · 4 · 3,5 → 4,375 → **4,4**.
- Note visée : objectif déjà atteint, atteignable, impossible.
- Tests « par propriétés » : la moyenne arrondie reste toujours entre la note minimale et la note maximale.

---

## 8. Stratégie de traduction

✅ **Vérifié** : 6 fichiers de **174 clés** chacun, avec les mêmes clés partout. Les clés sont regroupées par thème (`commun`, `langue`, `prenom`, `ecole`, `profil`, `matieres`, `matiere`, `notes`, `objectifs`, `horaire`, `notifs`, `bienvenue`, `ios`, `apercu`, `marque`, `type`). Les variables s'écrivent `{n}`, `{prenom}`… et `*mot*` sert à mettre un mot en valeur. Ces clés ne couvrent **que l'onboarding** : les écrans des onglets sont en français en dur dans les maquettes.

💡 **Système proposé**
- `src/i18n/locales/*.json` : le **français est la référence**. Les clés existantes sont reprises, et celles des onglets sont ajoutées.
- **Clés typées** : le type `TranslationKey` est généré à partir de `fr.json`. Une clé inconnue est une erreur de compilation.
- **Pluriels** : clés `_one` / `_other` choisies avec `Intl.PluralRules`. Aujourd'hui, `"{n} cours"` donnerait « 1 classes » en anglais.
- Mise en valeur `*mot*` : transformée en éléments React, jamais en HTML.
- Dates, nombres et « dans 3 jours » sont formatés par `Intl` selon la langue (avec la **variante suisse** si le téléphone est en `fr-CH` ou `de-CH`, comme dans les maquettes).
- Changement de langue **immédiat**, sans rechargement : la langue est un état React.
- **Contrôles automatiques** : mêmes clés dans les 6 langues, mêmes variables `{…}` dans chaque traduction, aucun texte en dur dans les composants (règle ESLint). En cas de clé manquante, le français s'affiche.
- **Contenu des profils** : les noms de matières passent par `catalogKey` → `matiere.<cle>` (déjà prévu dans les fichiers). Les noms d'établissements et de cantons restent dans leur langue d'origine. Ce que l'élève écrit n'est **jamais** traduit.

---

## 9. Design system (identité Néon, sans refonte)

> **Mise à jour (refonte « Encre et ardoise », après le lot 3.4)** : direction validée par le propriétaire du
> projet ; les jetons et les composants passent progressivement à un fond neutre, une seule couleur d'action
> (encre bleue) et les couleurs de matières inchangées. Les maquettes Néon restent archivées dans `agendo/`.
> Suivi : `agendo-app/docs/refonte-suivi.md`. Le texte ci-dessous décrit la version d'origine.

✅ **Jetons vérifiés** dans la V2 et le kit : `--fond #0B0D17`, `--carte rgba(255,255,255,.06)`, `--carte-pleine #151827`, `--bord rgba(255,255,255,.12)`, `--texte #F4F5FB`, `--texte-2 #9A9CC0`, `--degrade (violet #7C5CFF → rose #FF5CA8)`, `--neon (cyan #22D3EE → violet → rose)`, accents vert, orange, rouge, jaune et violet, plus une **variante claire**. Police **Outfit**. Rayons de 13 à 28 px.

💡 Les jetons deviennent `ui/tokens.css`, avec les mêmes valeurs et des noms anglais (`--color-bg`, `--color-surface`, `--gradient-brand`…). Le thème se change avec `data-theme` sur la page, comme dans les maquettes.

| Composant | Origine (classe CSS de la V2) | Remarque |
|---|---|---|
| `Card` (variantes `plain`, `glass`) | `.sobre`, `.carte` | |
| `HeroCard` | `.heros` | **seule** carte à dégradé (règle de la V2) |
| `Button` (`primary`, `secondary`, `ghost`), `IconButton`, `Fab` | `.bouton-principal`, `.bouton-second`, `.bouton-icone`, `.fab` | toujours un vrai `<button>` |
| `TabBar` | `.onglets` | 5 onglets, pastille de compteur |
| `SubjectDot` | `.pastille-m` | couleur validée, icône en texte |
| `Tag` / `Badge` | `.tag`, `.echeance` | variantes retard / aujourd'hui / type |
| `SegmentedControl`, `ChipGroup` | `.segments`, `.onglets-taches`, `.puces` | sémantique de boutons radio |
| `BottomSheet` | `.feuille`, `.voile`, `.tirette` | gestion du focus, fermeture par glissement et touche Échap |
| `Modal` | (fenêtre de l'onboarding) | |
| `TextField`, `Select`, `Toggle`, `Stepper` | `.champ`, `.selecteur`, `.inter`, stepper des objectifs | avec étiquette accessible |
| `Checkbox` (rond) | `.coche` | animation de coche |
| `ProgressRing`, `CountdownRing`, `SegmentedProgress`, `ProgressBar` | anneaux, `.minuteur`, `.progression-jour`, `.vers-objectif` | |
| `TimelineRow` | `.creneau` | |
| `PriorityBars` | `.priorite` | doublé d'un texte lisible par les lecteurs d'écran |
| `Carousel` | `.carrousel` | défilement avec aimantation |
| `SectionHeader` | `.titre-section` | |
| `Avatar` (avec anneau) | `.anneau-avatar` | |

**Accessibilité 💡** (corrige les constats de l'audit) :
- vrais boutons partout et focus visible ;
- zones tactiles d'au moins 44 px ;
- contraste vérifié automatiquement (axe-core dans Playwright) ;
- textes de 12 px minimum ;
- `prefers-reduced-motion` respecté ;
- information jamais portée par la seule couleur (rouge = « Hier » écrit).

---

## 10. Stratégie de tests 💡
| Niveau | Outil | Contenu | Quand |
|---|---|---|---|
| Unitaires | Vitest | moteur de moyennes, dates (semaines A/B, vacances, « prochain cours »), schémas Zod, migrations, conversion de l'ancienne app, i18n (même clés, mêmes variables) | à chaque modification |
| Données | Vitest | validation de **tous** les fichiers `profiles/data/*` et `locales/*` | à chaque modification |
| Composants | Testing Library | formulaires, coche, feuilles, changement de langue | par fonctionnalité |
| Bout en bout | Playwright (format iPhone) | onboarding complet → Aujourd'hui ; ajouter un devoir, fermer, rouvrir ; import d'un fichier piégé (doit être refusé) ; mode hors ligne ; accessibilité (axe) | avant chaque publication |
| Sécurité | Vitest + Playwright | **les deux fichiers piégés de l'audit** (icône HTML, devoir sans date) deviennent des tests permanents | toujours |

### 10.1 Intégration continue (décision D)
**Façon de travailler** : chaque lot est développé sur une **branche** (`agendo/lot-2-moteur`…), puis proposé en **Pull Request**. Rien n'est poussé directement sur `main`.

Workflow prévu `.github/workflows/agendo-ci.yml`, déclenché par `pull_request` et `push` sur `main`, **uniquement si `agendo-app/**` ou `app/**` change** : l'ancienne app et les maquettes ne lancent rien.
| Étape | Commande | Bloquant |
|---|---|---|
| Installation reproductible | `npm ci` (avec `package-lock.json`), version de Node fixée | ✅ |
| Typage | `tsc --noEmit` | ✅ |
| Règles de code | `eslint` (textes en dur, `dangerouslySetInnerHTML`, indépendance du moteur) | ✅ |
| Tests unitaires et couverture | `vitest run --coverage` (moteur à 100 %) | ✅ |
| Données | validation de tous les profils et des 6 langues | ✅ |
| Compilation + cohérence de `app/` | `npm run build` puis `git diff --exit-code app/` | ✅ |
| Bout en bout | Playwright (format iPhone, hors ligne, fichiers piégés, axe) | ✅ |

**À faire de ton côté, dans les réglages GitHub** (je ne modifie aucun réglage) : activer la **protection de la branche `main`**. Ça se fait dans *Settings › Branches › Add rule* :
- exiger une Pull Request ;
- exiger que le contrôle `agendo-ci` réussisse avant l'intégration.

Je te guiderai au moment du lot 1. Sans cette protection, le workflow tourne quand même, mais il n'**empêche** pas une intégration.

⚠️ Conséquence : jusqu'ici, j'envoyais directement sur `main`. Pour Agendo, ce sera **toujours une Pull Request** que tu valides. L'ancienne app peut garder son fonctionnement actuel si tu le souhaites.

---

## 11. Migration des anciennes données

✅ **Vérifié** : l'ancienne app stocke un seul objet JSON (`version: 2`) sous la clé `agenda-chavanne` (`js/donnees.js` l. 7). Il contient `matieres`, `horaire.cours`, `devoirs`, `evaluations` (avec `note`), `vacances` et `reglages` (`debutSemestre2`, `objectif`, `derniereSauvegarde`). Le fichier exporté a la forme `{ application: "agenda-chavanne", exporteLe, donnees }`.

**Moyens de récupérer les données 💡**
1. **Principal : fichier exporté.** « Exporter » dans l'ancienne app, puis « Importer une sauvegarde de l'ancienne app » dans Agendo. Cela marche partout.
2. **Bonus : lecture directe.** Les deux apps ont la même origine (`isma-sol12.github.io`), donc Agendo **ouvert dans le navigateur** peut lire `localStorage["agenda-chavanne"]`, en lecture seule et sans jamais l'effacer. ⚠️ Sur iPhone, chaque app ajoutée à l'écran d'accueil a **son propre stockage** : depuis l'icône Agendo, seule la méthode 1 fonctionne.

**Correspondances**
| Ancien | Agendo | Attention |
|---|---|---|
| `matieres[]` (nom, couleur, icône, prof) | `Subject` + `Teacher` (un par nom de prof distinct) | nom reconnu dans le catalogue → `catalogKey`, sinon `customName` |
| `horaire.cours[]` (jour, début, fin, salle, prof) | `Course` (`week: "AB"`, `source: "import"`) | périodes H1… retrouvées d'après les heures de l'établissement |
| `devoirs[]` | `Homework` (`fait` → `doneAt`, priorité 2) | |
| `evaluations[]` sans note | `Assessment` | `epreuve` → `test` ; `coef` → `weight` ×100 |
| `evaluations[]` avec note | `Assessment` + `Grade` | `periodId` déduit de la date et de `debutSemestre2` |
| `vacances[]` | `Holiday` (`source: "manual"`) | |
| `reglages.objectif` et objectifs par matière | `Goal` | |
| `reglages.debutSemestre2` | 2 `AcademicPeriod` (avant/après cette date) | seul cas où l'on crée exactement 2 périodes : c'est ce que l'ancienne app utilisait |
| `evaluations[].note` | `Grade.periodId` | période déduite de la date |
| identifiants anciens | **nouveaux UUID** + table de correspondance pendant la conversion | |

⚠️ **Différence de résultats à annoncer** : l'ancienne app arrondissait au **demi-point** (`js/moyennes.js` l. 27), alors qu'Agendo appliquera le **dixième**. Après l'import, un écran l'expliquera (« tes moyennes sont maintenant calculées comme au bulletin »). De même, d'anciennes notes hors demi-point, comme 4,8, sont **conservées telles quelles** et signalées.

La conversion est testée avec **une vraie sauvegarde anonymisée** de l'ancienne app placée dans `tests/fixtures/`.

---

## 12. Risques techniques
| Risque | Probabilité | Impact | Réponse |
|---|---|---|---|
| Règles genevoises mal comprises (périodes, sens de l'arrondi, disciplines comptées) | moyenne | **élevé** (moyennes fausses) | relire le RGymCG avant le lot 2 ; règles dans le profil ; tests |
| **iOS efface le stockage** d'une app web non utilisée pendant 7 jours dans Safari | moyenne | élevé | installation sur l'écran d'accueil encouragée, `storage.persist()`, rappels d'export |
| Stockages séparés sur iPhone (Safari et icône) | certaine | moyen | avertissement dès l'écran 1 (déjà dans les maquettes) |
| Conflit avec le service worker de l'ancienne app sur `/agenda/` | faible | faible | portée plus précise pour Agendo, test hors ligne dédié |
| Migrations Dexie mal écrites → données perdues | faible | **élevé** | tests de migration, instantané avant chaque mise à jour de schéma |
| Surcharge pour un développeur seul (pile React et outils) | moyenne | moyen | architecture par fonctionnalité, petites étapes validées, tests automatiques |
| Traductions incomplètes sur les nouveaux écrans | élevée | faible | repli sur le français, test de parité, traduction par lots |
| Grille tactile (glisser, étirer) peu fiable sur iOS | moyenne | moyen | MVP : toucher seulement ; glisser en v1.2 |
| Évolution vers la synchronisation | — | — | UUID, `updatedAt`, `rev`, `deletedAt` prévus dès la version 1 |
| Données de mineurs | — | élevé si fuite | tout local, CSP, aucun service tiers, partage sans données personnelles |

---

## 13. Ordre précis d'implémentation 💡
Chaque lot se termine par une **démonstration et ta validation**, avant de passer au suivant.

| # | Lot | Contenu | Résultat vérifiable |
|---|---|---|---|
| 0 | **Vérifications** | directives sur la note de période, les arrondis intermédiaires, les disciplines comptées, les périodes à Genève (§7.0) | ⚠️ levés ou gardés « à confirmer » |
| 1 | **Socle + CI** | Vite + React + TS + ESLint + Vitest + PWA + police locale + CSP + jetons Néon + `AppShell` vide (5 onglets) **+ workflow `agendo-ci`** + première Pull Request + protection de `main` (par toi) | page en ligne sur `/agenda/app/`, installable, hors ligne ; CI verte |
| 2 | **Moteur de moyennes** | `engine/grades` + tous les tests | tableau de cas limites vert |
| 3 | **Modèle et stockage** | schémas Zod, Dexie v1, repositories, mode secours | tests de validation et de migration verts |
| 4 | **Traduction et profils** | i18n typée + 6 langues + chargement des profils (3 niveaux) | test de parité vert |
| 5 | **Design system** | composants `ui/` de la §9 + page de démonstration | rendu identique à la V2 |
| 6 | **Onboarding** | étapes 1 à 7 et 9 (les notifications viendront plus tard) | profil créé et enregistré |
| 7 | **Aujourd'hui V2** | avec de vraies données | écran de référence fonctionnel |
| 8 | **Horaire** | grille de saisie, vues jour et semaine, cours annulé | |
| 9 | **Devoirs et évaluations** | ajout rapide, filtres, révisions | |
| 10 | **Moyennes** | notes, objectifs, simulateur, graphique | |
| 11 | **Matières et réglages** | page matière, thème, langue, réinitialisation | |
| 12 | **Sauvegarde** | export, import sécurisé, **import de l'ancienne app** | données de Bao récupérées |
| — | **MVP** | Bao passe sur Agendo, l'ancienne app reste en ligne | |
| 13+ | v1.1 / v1.2 | absences et photos, partage d'horaire (QR), notifications, import .ics, glisser-étirer | |

---

## Architecture cible : version finale, à valider

1. **Sources** dans `agendo-app/`, **version compilée seulement** dans `app/` (régénérée, jamais modifiée à la main, contrôlée en CI) → `isma-sol12.github.io/agenda/app/`. Ni l'ancienne app, ni `agendo/`, ni les réglages de GitHub Pages ne changent.
2. **React + TypeScript strict + Vite** (`base: "/agenda/app/"`, `outDir: "../app"`) **+ vite-plugin-pwa** ; styles en **CSS Modules** avec les jetons Néon de la V2.
3. **Noms en anglais, commentaires et documentation en français** ; un adaptateur relie les profils JSON existants (clés en français) aux types anglais.
4. Code **organisé par fonctionnalité** ; `domain/` (modèle) et `engine/` (calculs) sont **séparés de l'interface**, et cette séparation est imposée par ESLint.
5. **Dexie** (18 tables, dont `years`, `periods` et `tombstones`) ; **périodes d'enseignement en nombre libre (1 à 6)** ; identifiants **UUID** ; dates `AAAA-MM-JJ` ; champs de synchronisation dès la version 1, et `changesSince()` testé.
6. **Zod** pour toutes les données qui entrent, import en une seule transaction avec un instantané de sécurité, mode secours, les fichiers piégés de l'audit en tests permanents.
7. **Moteur de moyennes en entiers**, entièrement piloté par `GradingRules` (pas, arrondi à chaque niveau, sens de l'arrondi, poids, disciplines comptées), **couverture 100 %** sur les cas limites.
8. **i18n** maison typée, 6 langues, pluriels, aucun texte en dur.
9. **CI GitHub Actions** sur chaque Pull Request et sur `main` : typage, règles de code, tests, données, cohérence de `app/`, Playwright. Protection de `main` à activer par toi.
10. **Confidentialité** : tout sur l'appareil, police locale, CSP, aucun service tiers.

**Version iOS minimale supportée : iOS 16** (Safari 16, sortie septembre 2022). Raisons techniques :
`container-type: size` (container queries de la grille Horaire) et `overscroll-behavior-x: contain`
(confinement du scroll horizontal) ne sont supportés qu'à partir de Safari 16. Sur iOS 15 et antérieur,
la grille s'affiche sans adaptation du texte à la hauteur des blocs. Validation couverte : Chromium
(émulation iPhone 13) ; validation non couverte : Safari iOS réel. À tester manuellement avant production.

**Points encore ouverts** (ils ne bloquent pas les lots 1 à 4) :
- les directives genevoises sur la note de période, les arrondis intermédiaires, le sens de l'arrondi, les disciplines comptées et les périodes (§7.0). Ils doivent être levés **avant le lot 10 (Moyennes)** ; le moteur, lui, peut être construit dès maintenant puisqu'il est configurable.

**Validation demandée :** si tu valides cette version, je commence par le **lot 1 (socle + CI)** sur une branche, avec une **Pull Request**. Aucun fichier ne sera créé avant ta réponse.
