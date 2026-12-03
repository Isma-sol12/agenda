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
| 3.0 | Fondations de l'interface | validée |
| 3.1 | Configuration minimale (modifiable ensuite) | terminée, en attente de validation |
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

## 3.1 — Configuration minimale, modifiable ensuite

**Premier lancement** (`src/features/setup/`, détail dans `src/features/README.md`) : tant que la
configuration n'est pas terminée, un écran en 6 étapes courtes remplace l'application (sans barre
d'onglets) : prénom (facultatif, « Passer »), canton et type d'école, établissement et année
d'études, dates de l'année, nombre et dates des périodes, matières. Une question à la fois, retour en
arrière possible, focus sur le titre de chaque étape. **Rien n'est écrit avant « Terminer »** : tout
est alors enregistré en une seule transaction ; en cas d'erreur, rien n'est écrit et les réponses
restent affichées.

**Aucune règle présentée comme officielle sans vérification** : la carte « Ce qu'Agendo sait de ton
école » compte les règles vérifiées, à confirmer et laissées au choix, avec leur statut réel (Collège :
10 vérifiées, 5 à confirmer, 3 laissées au choix ; ECG et Commerce : aucune vérifiée) ; le canton
d'exemple est signalé ; seul l'horaire d'André-Chavanne est annoncé comme vérifié.

**Rien n'est supposé** : aucun nombre de périodes n'est présélectionné (S4) ; les dates de l'année
sont saisies (S5) ; le nom de l'année et le découpage égal des périodes sont présentés comme de
simples propositions ; les matières du profil sont des suggestions, les options ne sont pas cochées.

**Réglages** (`#/settings`, bouton ⚙️ de l'onglet Matières) : prénom, école, année et périodes, ajout
de matières du catalogue se corrigent séparément, sans réinitialiser Agendo :
- le profil garde tout le reste (date de configuration comprise) ; `expectedRev` évite d'écraser une
  modification faite dans un autre onglet ;
- `YearsRepository.savePlan` modifie l'année et ses périodes en une transaction : une période garde
  son identifiant, donc ses notes ; **une période qui contient des notes ne peut pas être retirée**
  (refus `inUse`, rien n'est écrit) ;
- une matière déjà présente n'est jamais ajoutée deux fois ; les matières, cours, devoirs et notes ne
  sont jamais touchés par une modification de la configuration.

**Données d'avant 3.1** : une base qui contient déjà des données mais pas de configuration terminée
affiche le premier lancement en reprenant le profil et l'année déjà enregistrés ; les matières
existantes sont gardées et signalées.

**Stockage persistant** : demandé au navigateur à la fin du premier lancement
(`requestPersistentStorage`, lot 2) ; sans effet s'il est refusé — l'export (3.2) reste la protection.

**Prénom facultatif** : `StudentProfileSchema.firstName` est devenu facultatif (assouplissement, aucune
migration nécessaire : toute donnée valide avant l'est encore).

**Corrections faites en cours d'étape** :
- valider la petite feuille « nouvelle matière » envoyait aussi le formulaire de l'étape (l'événement
  React remonte malgré le portail) : propagation arrêtée, test ajouté ;
- « Mon établissement n'est pas dans la liste » n'affichait pas le champ du nom tant qu'il était vide ;
- pendant l'ouverture de la base, l'application apparaissait puis laissait place à un écran de
  chargement : un seul écran de chargement désormais ;
- contraste du rouge d'erreur en thème clair (`--color-danger` : `#dc2626` → `#b91c1c`, 4,4:1 → plus
  de 5,9:1 sur le fond clair), relevé par axe.

**Dates au format suisse `JJ.MM.AAAA`** (correction demandée à la relecture) : les champs natifs
(`type="date"`) suivaient la langue du téléphone (MM/JJ/AAAA sur un appareil en anglais). Ils sont
remplacés par `DateField` (`src/ui/components/`) et `src/domain/display-date.ts` :
- seul l'affichage change : la base enregistre toujours `AAAA-MM-JJ`, comme avant ;
- la saisie se lit toujours jour, mois, année (`24.08.2026`, `24.8.2026`, `24/08/2026`, `24082026`…) ;
  une date impossible (`31.02.2027`) ou à l'américaine impossible en Suisse (`08.24.2026`) est refusée
  avec un message rappelant le format, jamais corrigée en silence ;
- une date en cours de frappe ne redécoupe pas les périodes ;
- tests contre l'inversion jour/mois : `05.03.2027` = 5 mars (jamais 3 mai), aller-retour exact
  affichage → saisie pour 2 000 jours tirés au hasard entre 1990 et 2100, composant, parcours et e2e
  (valeur affichée et valeur lue dans IndexedDB).

**Différences assumées avec la maquette `agendo/01-onboarding.html`** : pas d'étape « langue » (le
français est la seule langue de l'interface) ni de bouton de thème (le thème suit le système) ; pas
d'étapes « horaires des cours » et « vacances » (3.3, saisie libre, S5). Les Réglages sont des cartes
avec un bouton « Modifier » ; la liste complète de la maquette (thème, langue, notes, suivi, données)
viendra avec les étapes concernées (sauvegarde en 3.2).

**Nombre de tests** (Vitest, unitaires et composants) : 1 118 au commit de l'étape 3.1
(`fb26794`), 1 130 après la correction des dates (+ 12). Un comptage intermédiaire de 1 117 cité
dans le premier rapport précédait l'ajout du dernier test ; il ne figurait dans aucun fichier.
Tests de bout en bout (Playwright) : 30, dont 14 contrôles axe.

**Tests** : logique pure (`setup.test.ts`), enregistrement (`save.test.ts`), composants (premier
lancement, aiguillage, Réglages, matières, champs de choix), `year-plan.test.ts` ; e2e
`tests/e2e/onboarding.spec.ts` (parcours complet, rechargement, premier lancement interrompu,
modifications sans perte avec une note dans une période) ; axe en clair et sombre sur chaque étape et
sur les feuilles des Réglages. Les autres e2e terminent d'abord un premier lancement minimal
(`tests/e2e/setup.ts`).
