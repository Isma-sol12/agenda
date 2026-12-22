# Agendo — Lot 4 : traduction (suivi)

Branche `agendo/redesign`. Rien n'est fusionné dans `main`, aucune PR touchée. Le lot 4 d'origine (« Traduction et
profils », `docs/architecture.md`) a été découpé : les **profils** étaient déjà faits au lot 2 (canton, type d'école,
établissement, règles de notes) ; reste la **traduction**.

## Décisions validées

| # | Décision |
|---|---|
| D0 | Seulement 4.1 à 4.3 maintenant ; les traductions complètes et le choix de langue dans Réglages attendent la fin des écrans |
| D1 | Les 5 traductions (en, de, it, es, pt) et leur relecture humaine sont reportées |
| D2 | Objectif final : 6 langues (français, anglais, allemand, italien, espagnol, portugais) |
| D3 | Formats suisses JJ.MM.AAAA et « 8h15 » dans toutes les langues |
| D4 | Un seul profil scolaire par appareil, aucun système multi-élèves |
| D5 | Le français reste la langue initiale ; détection automatique à étudier à l'étape 6 de la refonte |
| — | Le texte affiché « JJ.MM.AAAA » passe dans `fr.json` ; saisie, validation et stockage des dates restent indépendants de la langue |

## Étapes

| Étape | Contenu | État |
|---|---|---|
| 4.1 | Langue active | faite, en attente de validation |
| 4.2 | Formats et tris | faite, en attente de validation |
| 4.3 | Test de parité des langues | fait, en attente de validation |
| 4.4 | Les 5 traductions et leur relecture | reportée (après les écrans) |
| 4.5 | Choix de la langue dans Réglages | reportée (après les écrans) |

## 4.1 — Langue active

- `src/i18n/index.ts` : les dictionnaires sont trouvés tout seuls dans `src/i18n/locales/*.json`. `getLanguage()`
  donne la langue réellement utilisée ; `setLanguage()` n'active une langue **que si son dictionnaire existe**, sinon
  le français reste actif. `t()` garde sa signature (une langue passée explicitement l'emporte).
- `<html lang>` dit toujours la langue réellement affichée : un lecteur d'écran ne lit jamais du français avec une voix
  d'une autre langue.
- `SetupGate.tsx` : le composant `LanguageGate` applique `settings.language` **dans un effet de mise en page**, et
  n'affiche le contenu qu'une fois la langue appliquée ; sa clé est la langue, donc un futur changement de langue
  ré-affichera tout. L'écran d'ouverture et le mode secours restent en français.
- **Pourquoi pas pendant le rendu** (première version, abandonnée) : un appel qui modifie la langue du module pendant le
  rendu est inoffensif en StrictMode (double rendu, appel idempotent), mais **pas en rendu concurrent** : une transition
  abandonnée avait quand même changé la langue du module, puis un rendu urgent ordinaire affichait un composant dans
  la nouvelle langue à côté d'un autre resté dans l'ancienne (reproduit hors dépôt avec React 18.3.1). Dans un effet de
  mise en page, la langue n'est appliquée qu'à la validation de l'écran, avant l'affichage. Test : un rendu abandonné
  n'écrit jamais `<html lang>`.
- Aucune donnée touchée : `settings.language` existait déjà (fr, en, de, it, es, pt, défaut fr) et n'est que lu.
  Une sauvegarde qui contient `"de"` reste valide et s'affiche en français tant que `de.json` n'existe pas.

## 4.2 — Formats et tris

- Mois courts (« 30 nov. ») : 12 clés `schedule.month.short.1` à `.12` de `fr.json` (au lieu d'une liste en dur).
- Modèle de saisie de date : clé `common.datePattern` (« JJ.MM.AAAA ») ; le champ de date l'utilise pour son texte
  d'aide. La constante `DISPLAY_DATE_PATTERN` du domaine est supprimée (le domaine n'importe pas `i18n`).
  `parseDisplayDate`, `formatDisplayDate` et la saisie ne changent pas (jour, mois, année, toujours).
- « 8h15 » : inchangé (format suisse retenu).
- `src/i18n/collate.ts` : `compareNames`, tri d'affichage qui suit la langue active (sans tenir compte des accents ni de
  la casse, nombres lus comme des nombres). Utilisé par les matières (liste et archivées) et les devoirs.
- `sameName` (`schedule/actions.ts`), qui repère deux noms identiques, reste en français : c'est une règle, pas un
  affichage.
- `setup.ts` (liste des établissements) trie aussi avec `compareNames` (il utilisait `localeCompare(…, "fr")` sans
  options). Ordre français identique pour les 20 établissements du catalogue (test contre l'ancien tri) ; la seule
  différence voulue : accents et casse ignorés, nombres lus comme des nombres (« Lycée 2 » avant « Lycée 10 »).

## 4.3 — Test de parité

`src/i18n/index.test.ts` vérifie, pour chaque fichier de `locales/` : le nom est une langue connue, mêmes clés que
`fr.json`, mêmes `{variables}`, aucun texte vide. La fonction de contrôle est elle-même testée sur de faux
dictionnaires (clé manquante, clé en trop, variable renommée, texte vide). Aujourd'hui seul `fr.json` existe.

## Reste à faire et points d'attention

- **4.4** : déposer `en.json`, `de.json`, `it.json`, `es.json`, `pt.json` dans `locales/` suffit, sans changer le code.
  Dès qu'un fichier existe, toute nouvelle clé du français doit y être traduite (le test de parité bloque la CI).
  D'où l'intérêt de traduire après les écrans.
- **Taille** : chaque langue ajoutera environ 45 Ko de texte (non compressé). Avec la découverte automatique, les six
  langues seraient chargées d'un coup (environ 270 Ko). À mesurer en 4.4 ; un chargement à la demande par langue
  est possible si la taille compte.
- **Vérifier à ce moment-là** : « t() suit la langue active » et « la langue passée à t() l'emporte » ne se vérifient
  réellement qu'avec au moins deux dictionnaires ; les tests actuels couvrent la logique de repli seulement.
- **Longueur des textes** : l'allemand est plus long ; prévoir un e2e de mise en page à 320 px lors de 4.4.

## Réserves (à lever avant de proposer le changement de langue, étape 4.5)

1. **Changement de langue à chaud non vérifié en navigateur.** Il n'existe encore qu'un dictionnaire (le français) :
   aucun test, unitaire ou e2e, ne peut passer d'une langue à une autre. Ce qui est vérifié : la langue n'est appliquée
   qu'à la validation de l'écran (`LanguageGate`), jamais dans un rendu abandonné, et une langue sans dictionnaire
   laisse le français affiché et `<html lang>` exact. À faire dès le deuxième dictionnaire : un e2e qui change de
   langue, vérifie les textes, `<html lang>` et la persistance après rechargement, et un test de mise en page à 320 px.
2. **Perte possible du contenu des formulaires.** `LanguageGate` recrée tout l'arbre quand la langue change (sa clé est
   la langue) : un formulaire ou une feuille ouverts à ce moment-là perdraient leur saisie. Sans effet aujourd'hui (la
   langue ne change pas en cours d'utilisation). À traiter en 4.5 : ne proposer le changement que depuis Réglages
   (aucune feuille ouverte), et demander confirmation ou garder la saisie si un formulaire est modifié.
