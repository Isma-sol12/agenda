# engine

Moteurs de calcul **purs** : sans React, sans stockage, sans API du navigateur (règle ESLint).
Couverture exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

## `grades/` : moyennes

| Fichier | Rôle |
|---|---|
| `fraction.ts` | Fractions exactes en `BigInt` (aucune virgule flottante, aucun dépassement) |
| `rounding.ts` | Arrondi à un pas (10 = dixième, 50 = demi-point) : `halfUp`, `halfDown`, `halfEven`, `down`, `up`, ou `none` |
| `averages.ts` | Note de période, note annuelle, moyenne générale ; contrôle des notes (échelle, pas, coefficient) |
| `year.ts` | Calcul complet d'une année : nombre libre de périodes, toutes les matières, tous les niveaux |
| `simulator.ts` | « Et si j'avais telle note ? » : recalcul complet avec des notes hypothétiques |
| `target.ts` | Note visée : essaie chaque note de l'échelle avec le même moteur, garde la plus petite qui suffit |

Le moteur **ne connaît aucun canton** et n'a **aucune valeur par défaut** : il reçoit un objet
`GradingRules` (`src/domain/schemas/grading.ts`) validé, qui fixe l'échelle, l'arrondi de chaque
niveau (pas et sens), et chaque choix d'agrégation (arrondies ou exactes, périodes ou matières vides,
pondération des matières). Les règles officielles viendront des profils (étape 2.4).

Une moyenne sans aucune note vaut `null`, jamais 0. Un objectif est comparé à la valeur **arrondie**.

## Tests
- table versionnée de cas limites : `tests/fixtures/grading-edge-cases.json` (calculée indépendamment) ;
- oracle indépendant : `tests/oracle/grades-oracle.ts` (autre algorithme, fractions non réduites) ;
- propriétés fast-check (1 000 tirages) : accord avec l'oracle, ordre indifférent, bornes, monotonie,
  idempotence, note visée vérifiée par recalcul.
