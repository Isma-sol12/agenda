# profiles

Profils scolaires : cantons, types d'école, établissements, et règles officielles de calcul.

## Fichiers

| Dossier | Contenu | Origine |
|---|---|---|
| `data/cantons/` (2) | Genève, Suisse (exemple) | Copie **identique** de `agendo/profils/` |
| `data/school-types/` (5) | Collège, ECG, Commerce, Suisse générique, Autre | Copie identique |
| `data/schools/` (16) | Établissements genevois | Copie identique de `agendo/profils/etablissements/` |
| `data/grading/` | Règles officielles du moteur, **une par type d'école**, avec un statut par règle | Propre à l'application |

Il y a **23** fichiers de profils d'origine. Un test vérifie que chaque copie est identique,
octet pour octet, au fichier validé dans `agendo/profils/` (qui ne doit jamais être modifié).

## Code

| Fichier | Rôle |
|---|---|
| `schemas.ts` | Schémas Zod des fichiers de profils (noms français des fichiers d'origine) et conversion en types de l'app |
| `catalog.ts` | Chargement de tous les fichiers (`import.meta.glob`), contrôles de cohérence, `resolveProfile` |
| `grading.ts` | Règles officielles par type d'école : statuts, gel en lecture seule, `resolveEffectiveRules` |

Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

## Règles officielles et préférences : séparation stricte

- Les règles officielles (`data/grading/*.json`) sont **gelées** au chargement (lecture seule)
  et ne sont jamais stockées dans les réglages de l'élève.
- Chaque règle porte un statut :
  - `verified` : confirmée par un texte officiel, cité dans `legalSource` (obligatoire) ;
    jamais pour un canton d'exemple, et jamais en contradiction avec le fichier canton ;
  - `toConfirm` : valeur provisoire, à afficher comme « à confirmer » ;
  - `notImposed` : le profil n'impose rien, l'élève configure. Réservé au nombre de
    périodes, aux coefficients des évaluations et aux disciplines exclues de la moyenne.
- Les règles ne sont **jamais partagées automatiquement** entre types d'école : Collège, ECG et
  École de commerce ont des règlements distincts.
- Collège de Genève (RGymCG C 1 10.71, art. 4 et 22 à 26 ; REST C 1 10.31, art. 27) : échelle
  1 à 6 au demi-point, 4,0 suffisant, arrondis au dixième, note annuelle et moyenne générale
  depuis les notes déjà établies au dixième, disciplines à poids égal (art. 22). À confirmer :
  sens de l'arrondi à mi-chemin, périodes et matières sans note. Non imposés : deux semestres,
  coefficients des évaluations, exclusion de l'éducation physique ou des options.
- ECG (RECG, art. 14, 17 et 20) et École de commerce (RCFPCom, art. 21 : coefficients fixés par
  les dispositions internes) : **toutes les règles « à confirmer »**, valeurs provisoires du
  fichier canton ; le commerce pondère les disciplines (`Subject.generalAverageWeight`, 1 par défaut).
- Les « semestres » d'un fichier canton ne sont qu'une suggestion de pré-remplissage.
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
