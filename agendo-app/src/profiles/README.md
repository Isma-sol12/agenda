# profiles

Profils scolaires : cantons, types d'école, établissements, et règles officielles de calcul.

## Fichiers

| Dossier | Contenu | Origine |
|---|---|---|
| `data/cantons/` (2) | Genève, Suisse (exemple) | Copie **identique** de `agendo/profils/` |
| `data/school-types/` (5) | Collège, ECG, Commerce, Suisse générique, Autre | Copie identique |
| `data/schools/` (16) | Établissements genevois | Copie identique de `agendo/profils/etablissements/` |
| `data/grading/` | Règles officielles du moteur, par canton, **avec un statut par règle** | Propre à l'application |

Il y a **23** fichiers de profils d'origine. Un test vérifie que chaque copie est identique,
octet pour octet, au fichier validé dans `agendo/profils/` (qui ne doit jamais être modifié).

## Règles officielles et préférences : séparation stricte

- Les règles officielles (`data/grading/*.json`) sont **gelées** au chargement (lecture seule)
  et ne sont jamais stockées dans les réglages de l'élève.
- Chaque règle porte un statut : `verified` (présente dans le fichier canton validé) ou
  `toConfirm` (valeur provisoire, à afficher comme « à confirmer »). Une règle ne peut être
  `verified` que si le fichier canton validé la contient, et jamais pour un canton d'exemple.
- `Settings.gradingPreferences` : affichage seulement, aucun champ de calcul.
- `Settings.customGradingRules` : utilisées **uniquement** sans profil officiel (« Autre »).
  `resolveEffectiveRules` donne toujours la priorité aux règles officielles.
- Les listes de matières des types d'école sont des **exemples** (`exemple: true`) :
  des suggestions, jamais des matières officielles.

## Ajouter ou faire évoluer un profil

Déposer un fichier JSON dans le bon dossier suffit (`import.meta.glob`) : ni le code du
catalogue ni le moteur de moyennes ne changent. `buildCatalog` vérifie la cohérence
(références, horaires, contradictions avec le fichier canton) et `loadCatalog` refuse
de démarrer sur un catalogue incohérent. Les tests échouent donc dès qu'un fichier est faux.
