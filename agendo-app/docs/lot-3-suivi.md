# Agendo — Lot 3 : interfaces des onglets (suivi)

Branche `agendo/lot-3-interfaces`, partie de `agendo/lot-2-donnees` ; Pull Request n° 3 (brouillon)
empilée sur la n° 2. **Rien n'est fusionné dans `main`.** Chaque étape est validée avant la suivante.

## Décisions validées

| # | Décision |
|---|---|
| T1 | Branche `agendo/lot-3-interfaces` depuis `agendo/lot-2-donnees`, PR n° 3 empilée, aucun merge automatique |
| T2 | La sauvegarde est accessible dans l'interface (3.2) avant la saisie de données importantes |
| T3 | Groupe « Cette semaine » ajouté aux devoirs, changements de semaine testés |
| T4 | `@axe-core/playwright` dans les seules dépendances de test |
| T5 | Graphique d'évolution des moyennes reporté au lot 3 bis |
| T6 | Modification et archivage des matières en 3.3, confirmation avant archivage |
| S1 | Règles non confirmées du Collège gardées comme telles |
| S2 | Aucune règle ECG ou Commerce présentée comme officielle sans vérification |
| S3 | Date de référence de la semaine A choisie par l'élève et modifiable ; la semaine n'est jamais devinée |
| S4 | Périodes choisies par l'élève, deux semestres jamais imposés |
| S5 | Horaires et vacances : sources officielles vérifiées seulement ; saisie libre en attendant |
| — | La configuration initiale reste modifiable plus tard, sans réinitialisation ni perte de données |

## Étapes

| Étape | Contenu | État |
|---|---|---|
| 3.0 | Fondations de l'interface | terminée, en attente de validation |
| 3.1 | Configuration minimale (modifiable ensuite) | — |
| 3.2 | Sauvegarde dans l'interface | — |
| 3.3 | Horaire, modification et archivage des matières | — |
| 3.4 | Devoirs | — |
| 3.5 | Évaluations | — |
| 3.6 | Moyennes | — |
| 3.7 | Aujourd'hui | — |
| 3.8 | Documentation et validation | — |

## 3.0 — Fondations de l'interface

**Composants Néon** (`src/ui/components/`, détail dans `src/ui/README.md`) : `Button`, `Card`,
`SectionHeader`, `TextField`, `States` (chargement, vide, erreur), `Sheet` (feuille du bas modale),
`ConfirmDialog`, `Toast` (message temporaire avec « Annuler »).

**Horloge** (`src/app/clock.tsx`) : `useNow()`, `useToday()` ; mise à jour au début de chaque minute
(minuit compris) et dès le retour dans l'app ; horloge simulée dans les tests.

**Données vivantes** (`src/app/live.ts`, `src/db/subscriptions.ts`) : après chaque écriture validée
(jamais avant, jamais en cas d'échec), les écrans relisent les données, dans cet onglet et dans les
autres onglets ouverts (message sans aucune donnée). Seule la lecture la plus récente est affichée.

**Onglet Matières** passé sur ces composants : ajout dans une feuille du bas (non fermable pendant
l'enregistrement, focus rendu au bouton d'origine), confirmation par message temporaire, liste mise à
jour automatiquement.

**Accessibilité** : `tests/e2e/accessibility.spec.ts` contrôle avec axe (WCAG 2.1 A et AA), en thème
clair et sombre, les 5 onglets et les états de l'onglet Matières.

Pas encore visible dans l'interface : `ConfirmDialog` (utilisé à partir de 3.2 et 3.3), `Card`,
`SectionHeader` et le bouton « Annuler » des messages (utilisés à partir de 3.3 et 3.4) ; ils sont
couverts par leurs tests de composants.
