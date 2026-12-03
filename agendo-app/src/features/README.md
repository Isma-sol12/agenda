# features

Fonctionnalités métier : composants, hooks et logique d'un écran (voir docs/architecture.md).
Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

## `subjects/` — onglet Matières (étape 2.8, version minimale)

| Fichier | Rôle |
|---|---|
| `SubjectsPage.tsx` | États : ouverture de la base, mode secours, chargement, erreur de lecture (Réessayer), liste vide, grille |
| `AddSubjectForm.tsx` | Nom, couleur, icône ; saisie gardée en cas d'erreur ; un seul enregistrement à la fois |
| `useSubjects.ts` | Lecture et ajout par le **dépôt des matières** (Zod + intégrité + transaction), puis relecture de la base |
| `subjects.ts` | Couleurs et icônes du catalogue, noms (catalogue traduit ou personnalisé), tri, contrôle du nom, messages d'erreur |

Règles :
- L'interface ne parle jamais à Dexie : `useDatabase()` (src/app/database.tsx) donne les dépôts ;
  la base est ouverte une seule fois au démarrage (main.tsx).
- Le formulaire fait un contrôle de confort (nom vide, 40 caractères) ; la validation qui fait foi
  est celle du dépôt, avant chaque écriture.
- Matières archivées ou supprimées : cachées. Ordre alphabétique (accents compris).
- Une nouvelle matière compte par défaut dans la moyenne générale (déclaration de l'élève) ; les
  règles officielles du profil décident quand elles tranchent.
- Pas encore disponible : modifier, archiver, supprimer une matière, enseignant et salle,
  suggestions du profil scolaire (après l'onboarding).
