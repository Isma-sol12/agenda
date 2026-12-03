# Agendo — application (sources)

Agenda scolaire pour élèves du secondaire II (lancement à Genève). PWA hors ligne, React + TypeScript + Vite.

> **Sources ici, version compilée dans `../app/`.** Ne jamais modifier `../app/` à la main : il est régénéré par `npm run build` et vérifié par la CI.

## Prérequis
- Node.js 22 (voir `.nvmrc`) et npm.

## Commandes
| Commande | Rôle |
|---|---|
| `npm ci` | installe les dépendances exactes (`package-lock.json`) |
| `npm run dev` | serveur de développement (http://localhost:5173/agenda/app/) |
| `npm run typecheck` | vérification TypeScript stricte |
| `npm run lint` | règles de code (textes en dur, HTML injecté, indépendance du moteur) |
| `npm test` / `npm run test:coverage` | tests unitaires (Vitest) / avec couverture |
| `npm run build` | compile vers `../app/` (servi sur https://isma-sol12.github.io/agenda/app/) |
| `npm run test:e2e` | tests de bout en bout sur `../app/` servi sous `/agenda/app/` (Playwright) |
| `npm run check` | tout ce qui précède sauf e2e, comme la CI |

## Organisation
Voir `docs/architecture.md` (architecture validée, version 2 + ajustements).

Chaque couche a son README (fichiers, règles, couverture) ; un test vérifie qu'ils décrivent
tous les fichiers sources (`tests/unit/docs.test.ts`).

- `src/app/` coquille, navigation, thème, service worker, accès de l'interface à la base, mode secours,
  horloge (`clock.tsx`) et données relues après chaque écriture (`live.ts`) (lot 3.0)
- `src/pages/` écrans provisoires (onglets pas encore construits)
- `src/features/` fonctionnalités métier — onglet Matières minimal (lot 2.8)
- `src/domain/` schémas Zod, types, relations, suppressions, format de sauvegarde (lot 2)
- `src/engine/` moteur de calcul des moyennes, pur — **aucune dépendance à l'interface** (lot 2)
- `src/db/` stockage Dexie : dépôts, migrations, sauvegarde, mode secours (lot 2)
- `src/services/` requêtes métier, lecture des sauvegardes, santé du stockage (lot 2)
- `src/profiles/` cantons, types d'école, établissements, règles officielles (lot 2)
- `src/ui/` design system Néon : jetons et composants (boutons, cartes, champs, feuille du bas,
  confirmation, états, messages) (lot 3.0)
- `src/utils/` petits outils · `src/i18n/` traductions (le français est la référence)
- `tests/` configuration, jeux de données, oracle, tests de bout en bout · `scripts/serve-pages.mjs` serveur local façon GitHub Pages

État du lot 2, fonctionnalités et procédure de test : `docs/lot-2-validation.md`.
Suivi du lot 3 (interfaces des onglets) : `docs/lot-3-suivi.md`.

## Conventions
- Noms (fichiers, variables, fonctions, composants) en **anglais** ; commentaires et documentation en **français**.
- Aucun texte d'interface dans le code : tout passe par `src/i18n/locales/`.
- Toute modification passe par une **Pull Request** ; la CI `agendo-ci` doit être verte.
