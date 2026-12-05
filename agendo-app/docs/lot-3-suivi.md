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
| 3.1 | Configuration minimale (modifiable ensuite) | validée |
| 3.2 | Sauvegarde dans l'interface | validée |
| 3.3 | Horaire, modification et archivage des matières (avec les compléments : déplacement vers un autre jour, corrections A/B, changement de jour) | validée |
| 3.4 | Devoirs | terminée, en attente de validation : 3.4.1 à 3.4.4 validées ; 3.4.5 (vérification finale) faite |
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

## 3.2 — Sauvegarde dans l'interface

Écran **Réglages → Sauvegarde** (`#/settings/backup`), code dans `src/features/backup/` (détail dans
`src/features/README.md`). Le moteur du lot 2 (`src/db/backup.ts`, `src/services/backup/`) est réutilisé
tel quel ; seuls ses messages passent désormais par le fichier de langue (`backup.*`).

| Exigence | Réalisation |
|---|---|
| Export complet et versionné | `agendo-AAAA-MM-JJ.json`, `format: "agendo-backup"`, `formatVersion: 1` ; toutes les collections, la corbeille, le journal des suppressions et les réglages ; jamais l'identifiant d'appareil ni les règles officielles. Le fichier porte son heure d'export (`lastBackupAt`) |
| Aperçu avant confirmation | Fichier, date d'export, prénom et école, version du format ; tableau « Ce qui va changer » (fichier / appareil) par type de données ; corbeille ; avertissements |
| Copie de sécurité automatique | Prise dans la même transaction que le remplacement ; les 3 dernières copies sont listées et restaurables |
| Annuler une restauration | Carte « Annuler la restauration » et « Annuler » dans le message ; l'annulation est elle-même précédée d'une copie : ni les anciennes ni les nouvelles données ne sont perdues |
| Fichiers invalides refusés sans rien modifier | Contrôles AVANT toute écriture : taille, JSON, format, version (plus récente, inconnue), schéma complet et strict (collection ou champ manquant, champ inconnu), doublons ; ancienne app et export brut reconnus. Message clair terminé par « Rien n'a été modifié. » |
| Aucune restauration partielle | Copie + remplacement en UNE transaction IndexedDB ; testé avec une panne au milieu (place pleine pendant l'écriture des notes) : état identique, aucune copie gardée |
| Stockage persistant | Carte « Protection du stockage » : état réel (activée, pas activée, inconnue) et « Demander la protection » ; la demande automatique après le premier lancement (3.1) est conservée |
| Rappel après 30 jours | Bandeau en haut des onglets : 30 jours après le dernier export (sans export : 30 jours après le premier lancement, jamais dès le premier jour), seulement s'il y a des données ; « Exporter maintenant » ou « Plus tard » (jusqu'à la prochaine ouverture) |

**Données réelles de test** : `tests/fixtures/school-year.ts` remplit la base par les vrais dépôts
(premier lancement Collège de Genève, deux périodes, trois matières, enseignant, cours A et B, cours
annulé, devoir rattaché à un cours, devoir à la corbeille, évaluation, notes dans chaque période,
vacances, objectif). Les tests vérifient une à une les relations après restauration (matière ↔ cours
↔ devoir, période ↔ note, évaluation ↔ note, exception ↔ cours, année affichée) et le retour exact à
l'état d'avant après « Annuler ».

**Différences assumées** : pas de partage direct (feuille de partage) : le fichier est téléchargé,
iOS propose « Enregistrer dans Fichiers ». Pas d'export chiffré (💡 plus tard) : l'écran prévient que le
fichier est en clair. L'import de l'ancienne application reste pour une étape ultérieure (fichier
reconnu, refusé avec explication).

**Nombre de tests** : 1 184 tests Vitest (1 130 après 3.1, + 54) ; 35 tests e2e (30 + 5), dont 16
contrôles axe (thèmes clair et sombre).

**Corrigé grâce aux tests et aux captures** : nom accessible du bouton « Remettre ces données » (doit
commencer par le texte visible) ; contraste du bandeau de rappel en thème clair ; l'aperçu s'ouvre en
haut (origine du fichier) ; une feuille ouverte passe désormais au-dessus du message temporaire, qui
cachait les boutons d'une confirmation (défaut présent depuis 3.0, vérifié par un test e2e).

## 3.3 — Horaire, modification et archivage des matières

Onglet **Horaire** (`#/schedule`) et **Réglages de l'horaire** (`#/schedule/settings`, aussi depuis
Réglages → « Horaire et vacances ») ; code dans `src/features/schedule/` (détail dans
`src/features/README.md`). Toutes les écritures passent par les dépôts du lot 2, en transactions.

| Exigence | Réalisation |
|---|---|
| Vues jour et semaine | Bascule Jour/Semaine ; semaine Lu–Ve (Sa/Di seulement s'ils ont des cours), grille horaire, cours côte à côte s'ils se chevauchent, ligne « maintenant » ; jour : bande des jours, cartes, pauses de 10 min ou plus, « Maintenant · 8h20 » ; flèches, balayage, « Revenir à aujourd'hui » |
| Ajouter, modifier, supprimer | Feuille « Nouveau cours » : matière, jour, plages H1…Hn ou heures libres sur 24 h (« 8h15 »), semaines, salle, enseignant·e (retrouvé sans tenir compte de la casse et des accents, sinon créé, dans la même transaction) ; chevauchement signalé sans bloquer ; suppression confirmée, « Annuler » la restaure avec ses exceptions |
| Semaines A, B, AB | Choix par cours ; la semaine A/B est **inconnue** tant que l'élève ne l'a pas indiquée (S3) : cours A et B tous deux montrés avec « A? » / « B? » et un avertissement ; ensuite A et B alternent, vacances comprises |
| Plages horaires | Source toujours dite : les tiennes ; profil **vérifié** (André-Chavanne) ; profil **à confirmer** (Voltaire, Ella-Maillart, Jean-Piaget, Nicolas-Bouvier, Sismondi…) avec « Ces plages sont justes » ; aucune (jamais inventée). Générateur (première plage, durée, pause, nombre) et saisie plage par plage |
| Annulé / déplacé un jour précis | Depuis la fiche du cours : « Annulé ce jour-là », « Déplacé ce jour-là… » (nouvel horaire et/ou salle, même date), « Rétablir » |
| Salles et enseignants | Salle du déplacement > du cours > habituelle de la matière ; enseignant du cours > de la matière |
| États | Ouverture, mode secours, chargement, erreur de lecture (« Réessayer »), sans année, sans matière, horaire vide (« Agendo ne remplit jamais l'horaire à ta place ») ; stockage plein : message « rien n'a été enregistré », saisie gardée |
| Rien d'inventé | Vacances seulement saisies par l'élève (« Agendo ne connaît pas les dates officielles ») ; plages non vérifiées et semaine inconnue listées sous « À vérifier » |
| Minuit, changement d'heure | Heures locales du téléphone ; l'écran suit minuit (date « aujourd'hui » non figée) et se relit au retour dans l'app ; testé en unitaire et en e2e à Genève (passage à l'heure d'été 28.03.2027, d'hiver 25.10.2026) |

**Matières (T6)** : toucher une matière ouvre « Modifier la matière » (nom, couleur, icône, salle
habituelle, enseignant·e). Un nom du catalogue inchangé reste traduit. « Archiver la matière » demande
confirmation ; rien n'est supprimé (ses cours restent dans l'horaire) ; section « Archivées » avec
« Réactiver » et « Annuler » dans le message.

**Différences assumées avec la maquette** : pas de partage par QR code, d'import ICS ni de grille de saisie rapide par glisser-déposer ;
pas d'actions « absent / retard / partager » ; devoirs et évaluations dans la fiche d'un cours viendront
avec 3.4 et 3.5. Le nom lu d'un cours commence par son texte visible (« Mathématiques D305, 10h10–11h45,
…, mardi 1 déc. ») pour la commande vocale (WCAG 2.5.3).

**Corrigé grâce aux tests et aux captures** : la ligne « maintenant » était cachée par un cours annulé
en cours ; noms de matières coupés au milieu (ellipse) ; contrastes de la salle dans les blocs (clair),
du texte secondaire des cartes et de l'heure « maintenant » (sombre) ; cours passés estompés par le fond
plutôt que par l'opacité ; noms accessibles des blocs et de la bande des jours alignés sur le texte
visible ; texte visible des blocs collé (« FrançaisB? »).

**Nombre de tests** : 1 341 tests Vitest (1 184 après 3.2, + 157) ; 41 tests e2e (35 + 6), dont 18
contrôles axe (thèmes clair et sombre).

### 3.3 — Compléments demandés à la relecture (validés)

| Demande | Réalisation |
|---|---|
| Déplacer un cours vers un autre jour, cette date seulement | « Déplacé ce jour-là… » → « Le même jour » / « Un autre jour » : n'importe quelle date de l'année scolaire, samedi et dimanche compris ; nouvel horaire et salle facultatifs. Exception `newDate` sur la séance d'origine : le cours habituel et les autres semaines ne changent jamais |
| Affichage aux deux jours | Jour d'origine : le cours reste à sa place, estompé, « Déplacé au samedi 5 déc. » ; nouveau jour : « Déplacé ici (du mardi 1 déc.) », la colonne Sa/Di apparaît. Un déplacement n'apparaît que si la séance d'origine a vraiment lieu (bon jour, validité, semaine A/B, pas de vacances) : jamais un cours inventé. « Prochain cours » suit le nouveau jour |
| Vacances, conflit | Nouvelle date pendant des vacances : avertissement nommant les vacances et case « Je confirme » obligatoire ; autre cours au même moment : avertissement, sans blocage ; date hors de l'année : refusée |
| Rétablir | Depuis le jour d'origine comme depuis le nouveau jour : « Rétablir le cours le 01.12.2026 » |
| Corrections A/B datées | Feuille « Semaine A ou B ? » : « À partir de cette semaine » **choisi par défaut** (correction datée du lundi : les semaines d'avant ne changent jamais) ou « Pour toute l'année » (nouvelle référence, corrections retirées) ; « Je ne sais pas » efface tout. Chaque choix a « Annuler » (réglages A/B d'avant rendus exactement). Réglages de l'horaire : liste « Dès le 04.01.2027 : semaine A » avec « Retirer » et « Annuler » |
| Rappel de reprise | Après des vacances couvrant au moins une semaine entière (lundi–vendredi), s'il y a des cours A ou B et une lettre connue : « Après « Vacances de Noël », la semaine du 4 janv. sera une semaine B (selon l'alternance). Est-ce bien le cas ? » [Oui, semaine B] [Non, semaine A]. Affiché dès la dernière semaine d'école avant les vacances (vacances accolées comprises) jusqu'à la fin de la semaine de reprise, et chaque fois que l'élève regarde la semaine de reprise ; disparaît une fois répondu (réponse enregistrée comme correction datée, annulable). Semaine entièrement en vacances : badge « Vacances » |
| Changer le jour habituel d'un cours qui a des exceptions | Défaut corrigé (avant : refus « informations non valides »). Aucune suppression automatique : les annulations et déplacements concernés sont **présentés un par un** (« Annulé le 30.11.2026 », « Déplacé le 07.12.2026 : au mercredi 9 déc. · 13h30–14h15 · B104 ») ; rien ne change sans « Changer le jour ». Une transaction : exceptions à la corbeille puis cours modifié ; si les exceptions ont changé entre-temps, rien n'est fait. « Annuler » (une transaction) : le cours reprend exactement ses champs d'avant et ses exceptions reviennent |

**Sauvegardes : format 2, géré explicitement.** Les deux nouveaux champs (`courseExceptions[].newDate`,
`settings.weekLetterCorrections`) font passer le format de sauvegarde de 1 à 2 :
- un fichier 1 (toutes les sauvegardes faites jusqu'ici) est toujours lu : migration 1 → 2 stricte (un
  fichier « 1 » qui contiendrait déjà un champ du format 2 est refusé, jamais accepté en silence) ;
- une version plus ancienne d'Agendo refuse un fichier 2 avec le message existant « version plus récente
  d'Agendo » ; aucune incompatibilité silencieuse ;
- la base IndexedDB passe en version 2 (numéro réel 20 : Dexie multiplie par 10), sans transformation
  des données (mêmes tables et index, pas de fonction `upgrade`) ; une copie de sécurité complète est
  prise juste avant, et si le passage échoue la base reste en version 1, intacte ;
- une version plus ancienne d'Agendo refuse d'utiliser cette base, sans rien y écrire : la version est
  comparée juste après l'ouverture, avant toute écriture (`src/db/open.ts`, contrôle présent depuis le
  lot 2.5), puis le mode secours « version plus récente » s'ouvre (export brut possible, rien n'est
  effacé). Pas de retour en arrière : une base en version 2 n'est plus utilisable par une application en
  version 1 (export brut seulement). Aucune version publiée n'est concernée : `main` ne contient que le
  socle du lot 1, sans base locale (ni Dexie ni IndexedDB) ; la base n'existe que depuis le lot 2, non fusionné ;
- la copie de sécurité prise avant le passage en version 2, comme les copies faites en version 1, reste
  restaurable (`snapshotRestorable` : aucune version intermédiaire ne transforme les données ni la
  structure ; les données sont revalidées avant d'être remises).
Testé : vrai passage d'une base 1 → 2 (données identiques, copie restaurable), fichiers 1 et 2, refus du 3.

**« Annuler » d'un changement de jour : ce qui est rendu exactement.** Tout le contenu métier (cours,
exceptions, tous les autres enregistrements) redevient identique ; seuls les champs de suivi avancent
(`rev`, `updatedAt`, `updatedBy`) et le journal des suppressions garde la trace des deux opérations,
comme pour toute restauration. Seul cas particulier : un enseignant **nouvellement créé** en même temps
(nom saisi dans le même formulaire) repart à la corbeille, d'où il reste restaurable.

**Corrigé grâce aux contrôles axe** : contraste du texte secondaire d'une carte de choix sélectionnée
(clair et sombre).

**Nombre de tests** : 1 424 tests Vitest (1 341 avant ces compléments, + 83) ; 46 tests e2e (41 + 5),
dont 20 contrôles axe (thèmes clair et sombre).

## 3.4 — Devoirs

**Plan validé** (sous-étapes validées une à une) : 3.4.1 logique et écritures, sans interface ; 3.4.2 page
Devoirs (liste, filtres, « Fait » annulable) ; 3.4.3 feuille d'ajout et de modification, suppression
annulable ; 3.4.4 liens avec l'horaire (devoirs dans la fiche d'un cours) ; la pastille de l'onglet, demandée avec la liste, est faite en 3.4.2 ; 3.4.5
e2e, axe, documentation, build, CI, captures.

**Décisions validées**
| # | Décision |
|---|---|
| D1 | Priorité à 3 niveaux : Haute (« ! » de la maquette), Normale (par défaut), Basse |
| D2 | « Cette semaine » : après demain, jusqu'au dimanche de la semaine en cours (vide le samedi et le dimanche) |
| D3 | Filtres : statut (À faire par défaut, En retard, Faits du plus récent au plus ancien, Tous) × matière, gardés dans l'adresse ; rien n'est effacé automatiquement |
| D4 | Pas de balayage en 3.4 : case « Fait » visible, modifier et supprimer dans la feuille du devoir |
| D5 | Date limite : « Prochain cours » (si l'horaire le permet), « Demain », « Autre date » ; date passée acceptée avec avertissement |
| D6 | Matière archivée : ses devoirs restent visibles ; plus proposée pour un nouveau devoir ; un devoir existant garde la sienne |
| D7 | Pastille de l'onglet : devoirs non terminés en retard ou à rendre aujourd'hui, chacun compté une seule fois |
| D8 | Tri : priorité haute, normale, basse ; à priorité égale, date limite la plus proche d'abord |

### 3.4.1 — Logique et écritures (validée)

- `src/services/queries/homework.ts` : groupe « Cette semaine » (`dueKindOf`, `DUE_KINDS`) ; passages de
  semaine testés (lundi, jeudi, vendredi, samedi, dimanche, changement d'année).
- `src/features/homework/homework.ts` : sections, tri (D8), filtres (D3), compteurs, pastille (D7),
  matières proposées (D6), filtres dans l'adresse.
- `src/features/homework/homework-form.ts` : valeurs de départ, nettoyage de la description, contrôles,
  avertissement de date passée (D5), choix rapides de date, messages d'échec.
- `src/features/homework/actions.ts` : ajouter, modifier (lien au cours retiré si la matière change),
  fait / à faire et « Annuler » exact, supprimer et « Annuler ».
- **Compatibilité** : aucune nouvelle version de la base (reste 2) ni du format de sauvegarde (reste 2) ;
  testé : base existante rouverte sans changement de version, devoirs 3.4 sauvegardés puis restaurés à
  l'identique, sauvegarde au format 1 avec devoirs restaurée.

**Nombre de tests** : 1 491 tests Vitest (1 424 avant, + 67) ; 46 tests e2e inchangés (aucune interface).

### 3.4.2 — Page Devoirs, liste (validée)

- **Écran `#/homework`** (remplace la page provisoire) : titre « Devoirs », pastilles de filtre « À faire »,
  « En retard · n », « Faits », « Tous » et liste « Matière » (toutes, puis les matières ; archivées avec des
  devoirs à la fin), gardées dans l'adresse ; une matière inconnue dans l'adresse est ignorée.
- **Groupes** En retard (titre et date en rouge, bord rouge), Aujourd'hui, Demain · vendredi, Cette semaine,
  Plus tard ; « Faits » du plus récent au plus ancien.
- **Ligne** (maquette) : case « Fait » native de 44 px à la couleur de la matière, description (3 lignes au
  plus, retours à la ligne gardés), matière (« (archivée) » si besoin), priorité écrite (« ! » = haute,
  « Basse »), date limite (année affichée si elle diffère). Toucher la description : modification (3.4.3).
- **« Fait » / « Remis à faire »** : message « « Fiche de lecture ch. 3 » : fait. » avec « Annuler » (état
  d'avant exact) ; case désactivée pendant l'écriture ; erreurs claires (stockage plein, modifié ailleurs).
- **États** : ouverture, mode secours, chargement, erreur avec « Réessayer », aucune matière (lien vers
  Matières), aucun devoir, filtre sans résultat (bouton « Voir tous les devoirs à faire », sauf si c'est déjà
  le filtre par défaut).
- **Mises à jour** : à minuit (groupes et pastille) et après chaque écriture, dans cet onglet ou un autre.
- **Pastille de l'onglet** (`TabBar`) : devoirs non terminés en retard ou à rendre aujourd'hui, chacun
  compté une fois ; « 99+ » au-delà ; phrase lue « Devoirs, 2 à rendre aujourd'hui ou en retard » ; 0 si la
  base n'est pas prête.

**Écarts assumés par rapport à la maquette** (accessibilité, aucun autre changement esthétique) : chiffre de
la pastille en texte foncé sur le rose (le blanc n'atteint pas le contraste AA) ; texte violet des filtres
actifs légèrement foncé en thème clair (AA) ; balayage non repris (décision D4) ; onglet « Évaluations »
absent jusqu'à l'étape 3.5.

**Nombre de tests** : 1 524 tests Vitest (1 491 avant, + 33) ; 53 tests e2e (46 + 7), dont 22 contrôles axe
(thèmes clair et sombre).

### 3.4.3 — Feuille d'ajout et de modification (validée, correction du message comprise)

- **Ajouter** : bouton flottant « ＋ » (maquette `.fab`, nom lu « Ajouter un devoir ») au-dessus de la barre
  d'onglets, et bouton « Ajouter un devoir » dans l'état « Aucun devoir ». Pas de bouton si aucune matière ne
  peut être proposée (toutes archivées) ; l'état « Aucune matière » renvoie toujours vers Matières.
- **Feuille « Nouveau devoir »** (maquette, bloc « Ajout rapide ») :
  - **Matière** : pastilles colorées sur une ligne qui défile (boutons radio natifs ; choisie = bordure,
    lueur et coche, pas seulement la couleur). Liste filtrée sur une matière : elle est déjà choisie et le
    curseur est directement dans « À faire ». Une matière archivée n'est jamais proposée pour un nouveau
    devoir (D6).
  - **À faire** : zone de texte de 3 lignes, retours à la ligne gardés ; compteur « n / 500 caractères » dès
    400 ; un texte trop long n'est jamais tronqué en silence (erreur, texte gardé).
  - **Pour le** : « Prochain cours » (avec jour, date et heure, seulement si l'horaire connaît un cours de
    cette matière ; il suit la matière si on la change ensuite, et disparaît s'il n'y en a pas), « Demain »,
    « 📅 Autre » qui ouvre un champ JJ.MM.AAAA. Rien n'est choisi d'office (D5). Date passée : acceptée, avec
    l'avertissement « le devoir sera classé « En retard » ».
  - **Priorité** : Haute (« ! »), Normale (choisie par défaut), Basse (D1).
- **Modifier** : toucher la description d'un devoir (bouton « Modifier : … », séparé de la case « Fait »)
  ouvre « Modifier le devoir » avec les valeurs existantes : matière choisie et montrée (focus dessus, même
  loin dans la ligne ; « (archivée) » si besoin), texte, priorité, carte de date correspondante (sinon
  « Autre » avec la date). L'état « fait » et le lien au cours sont gardés (lien retiré seulement si la
  matière change, sinon l'écriture serait refusée).
- **Supprimer** : « Supprimer le devoir » dans la feuille de modification → confirmation « Supprimer ce
  devoir ? » (focus sur « Annuler ») → message « « … » supprimé. » avec « Annuler » qui le rend tel qu'il
  était (corbeille, rien n'est effacé).
- **Jamais de perte de saisie** :
  - erreurs écrites à côté des champs (« Choisis une matière. », « Écris ce qu'il y a à faire. », « Choisis
    une date limite valide. »), qui disparaissent dès que la saisie est corrigée ;
  - échec d'écriture (stockage plein, base indisponible) : message dans la feuille, saisie gardée, rien
    d'enregistré ; « Ajouter le devoir » réessaie ;
  - devoir modifié ou supprimé entre-temps (autre onglet) : refus clair, rien n'est écrasé (`expectedRev`) ;
  - pendant l'enregistrement : champs désactivés, feuille non fermable, un seul envoi ;
  - fermer (Échap, voile, « Annuler ») une feuille dont la saisie a changé : confirmation « Abandonner ce
    devoir ? » / « Abandonner les modifications ? » ; « Annuler » rend la saisie intacte. Sans changement, la
    feuille se ferme directement.
- **Hors ligne** : ajout et modification fonctionnent et restent après rechargement (e2e).

**Écarts assumés par rapport à la maquette** : trois priorités au lieu de deux (D1, « ! Haute » remplace
« ❗ Importante ») ; bouton « Annuler » sous « Ajouter le devoir » ; coche sur la matière choisie
(repère non coloré).

**Correction demandée à la relecture : le message temporaire ne masque plus le bouton « ＋ »** (ni la barre
d'onglets). Quand un bouton flottant est affiché (attribut `data-floating-action`), le message se place
au-dessus de lui (règle CSS `body:has([data-floating-action])` dans `Toast.module.css`, tailles partagées
`--fab-size` et `--fab-gap` dans `tokens.css`) ; sans bouton flottant, il reste juste au-dessus de la barre.
Le bouton, sa position et la barre ne changent pas. Test e2e en thèmes clair et sombre : positions mesurées
(aucun chevauchement avec le bouton ni la barre), bouton et onglet utilisables pendant le message, et
placement sans bouton flottant (onglet Horaire) ; le test échoue si la règle est retirée.

**Aucune nouvelle version de la base ni du format de sauvegarde** : les écritures passent par les dépôts
existants (lot 2).

**Nombre de tests** : 1 546 tests Vitest (1 524 avant, + 22) ; 60 tests e2e (53 + 7, dont les 2 du message
temporaire), dont 24 contrôles axe
(feuille vide, erreurs, remplie, date passée, modification, confirmations d'abandon et de suppression, message
avec « Annuler », en thèmes clair et sombre).



### 3.4.4 — Liens entre les devoirs et l'horaire

**Décisions validées** :
- **D9** : la fiche d'un cours montre les devoirs **à faire** liés à ce cours et ceux de la même matière à
  rendre le jour de la séance (sans lien vers un autre cours) ; **un devoir n'apparaît qu'une fois**, même
  s'il remplit les deux conditions. Lien « Tous les devoirs de … » vers l'onglet Devoirs filtré.
- **D10** : lignes de l'onglet Devoirs (case « Fait » avec « Annuler ») ; toucher un devoir le modifie.
- **D11** : « Ajouter un devoir » depuis la fiche : matière préremplie, devoir lié au cours ; date à choisir ;
  pas de bouton si la matière du cours est archivée.
- **D12** : la feuille d'un devoir lié indique son cours ; changer de matière prévient que le lien sera retiré.
- **D13** : changer la matière d'un cours prévient l'élève, puis retire les liens en une transaction ; les
  devoirs sont gardés avec leur matière.
- **D14** (avec garanties renforcées) : « Annuler » la suppression d'un cours rétablit les liens, prudemment.
- **D15** : pas de mention « 📝 1 devoir » dans la vue jour.

#### 3.4.4a — Données et intégrité, sans interface (validée)

- **D14, comment les liens sont conservés** : rien de nouveau n'est stocké. La suppression d'un cours inscrit
  déjà au journal (`deletionLog`, lot 2), pour chaque devoir détaché, une entrée « detach » : devoir, champ
  `courseId`, opération (`batchId`), racine (le cours) et date de l'écriture. L'ancienne valeur est la racine :
  la cascade ne vide que les champs qui citent le cours supprimé. Le journal est enregistré sur l'appareil et
  voyage avec les sauvegardes (aller-retour testé).
- **D14, comment un devoir modifié entre-temps est détecté** : en détachant le devoir, la suppression lui a
  donné comme date de modification (`updatedAt`) exactement la date inscrite au journal. Chaque écriture
  suivante, dans cet onglet ou un autre (même base, même horloge), prend une date **strictement plus grande**
  (`nextStamp`). Si `updatedAt` diffère de la date du journal, le devoir a changé (texte, priorité, date,
  « fait », matière, suppression puis restauration…) : il est laissé tel quel.
- **D14, contrôle de l'appareil (`updatedBy`)** : le cours est lu tel qu'il est **supprimé** (état d'avant la
  restauration). La suppression n'est attestée que si sa dernière révision est la suppression elle-même
  (`updatedAt === deletedAt ===` date du journal) : son `updatedBy` est alors l'appareil qui a supprimé, et non le
  dernier appareil qui l'avait modifié avant. Le devoir doit porter ce même `updatedBy` ; sinon il est laissé tel
  quel (`otherDevice`), et une suppression non attestée ne relie rien (`unverified`). Défaut trouvé et corrigé à
  cette vérification : la restauration lisait le cours **après** l'avoir restauré, où `updatedBy` désigne
  l'appareil qui restaure (une restauration sur un autre appareil, après import, aurait été refusée) ; un essai
  par mutation confirme que les tests détectent ce défaut.
- **Règle des dates** : toute écriture, migrations comprises, doit obtenir ses dates par `nextStamp()`
  (documentée dans `db/README.md` et `db/context.ts`).
- **Condition préalable à la synchronisation (recommandation B, validée pour plus tard)** : entre appareils, deux
  horloges indépendantes peuvent donner la même date. Avant le lot de synchronisation, il faudra inscrire la
  version (`rev`) du devoir dans l'entrée « detach » du journal (format de sauvegarde v3, migration) et la
  comparer à la restauration. Non fait ici : format des sauvegardes inchangé, comme demandé.
- **D14, règles** (`domain/deletion.ts`, `planCourseRelinks`, fonction pure) : relié seulement si le devoir
  existe, n'est pas supprimé, n'a pas changé, n'a pas de lien, et si sa matière existe, n'est pas archivée et
  est celle du cours. Sinon : laissé tel quel, avec une raison (`missing`, `deleted`, `modified`, `linked`,
  `subjectGone`, `subjectArchived`, `subjectMismatch`, `unverified`, `otherDevice`). Sans entrée au journal (données importées sans
  journal), aucun lien n'est inventé. Seule la dernière suppression du cours compte.
- **D14, atomicité** : le plan est appliqué dans la transaction de la restauration du cours (`restore()` du
  dépôt) : cours, exceptions, liens et journal sont écrits ensemble, après contrôle d'intégrité ; un échec
  (stockage plein, panne en écrivant le journal) annule tout. Deux « Annuler » simultanés (deux onglets) :
  un seul réussit, l'autre reçoit « déjà actif ».
- **Format** : aucune nouvelle version de la base ni des sauvegardes ; les liens rétablis sont journalisés
  comme des entrées « restore » existantes, avec le champ (`field: "courseId"`), déjà prévu par le schéma.
- **D13** : `saveCourse` retire, dans la même transaction que la modification, le lien des devoirs liés quand
  la matière du cours change ; un refus (cours modifié entre-temps) ou un échec n'enregistre rien. Même matière :
  le lien est gardé. (Auparavant, ce changement était refusé par le contrôle d'intégrité.)
- **D9** : `courseHomework(data, course, sessionDate)` (un seul filtre sur la liste : aucun doublon possible) ;
  `linkedHomework(data, courseId)` pour l'avertissement de D13.
- **Tests du lot 2 adaptés** (4) : ils vérifiaient l'ancienne règle « le devoir détaché reste détaché » ; seule
  cette attente change.

**Nombre de tests** : 1 576 tests Vitest (1 546 avant, + 30) : 6 sur le plan pur (dont suppression non attestée
et autre appareil), 17 sur le dépôt (dont modifications concurrentes depuis un autre onglet, « Annuler » simultané,
deux échecs en pleine transaction ; et 7 tests explicites : même milliseconde, autre onglet dans la même
milliseconde, horloge reculée d'une heure, import de sauvegarde avec horloge de l'appareil en retard, cours modifié
par un autre appareil avant sa suppression, devoir réécrit par un autre appareil à la même date, cours révisé après
sa suppression), 4 sur `courseHomework` / `linkedHomework`, 3 sur le changement de matière ; 60 e2e.

#### 3.4.4b — Interface (validée, complément « Annuler » compris)

- **Fiche d'un cours** (`CourseHomework`, maquette 21-horaire écran 3) : section « Devoirs pour ce cours », avec
  « ＋ » à droite du titre, entre les informations du cours et les actions du jour. Liste = `courseHomework` (D9,
  un seul filtre : un devoir lié ET à rendre ce jour-là n'apparaît qu'une fois) ; message « Aucun devoir à faire
  pour ce cours. » sinon ; lien « Tous les devoirs de … » vers l'onglet Devoirs filtré sur la matière.
- **D10** : lignes `HomeworkRow` inchangées ; la case marque « fait » (la fiche ne montre que des devoirs à
  faire) ; toucher un devoir ouvre « Modifier le devoir » ; fermer, enregistrer ou supprimer ramène à la fiche.
- **Messages dans la fiche** : le message temporaire de l'app reste derrière une feuille ouverte (et la feuille
  rend le reste de la page inerte) ; son « Annuler » n'aurait pas pu être touché (défaut trouvé par l'e2e). Les
  messages « fait », « ajouté », « modifié », « supprimé » et leur « Annuler » s'affichent donc dans la fiche,
  comme l'état du jour (« annulé ce jour-là »). Composants partagés (feuille, message temporaire) inchangés.
- **D11** : « ＋ » ouvre « Nouveau devoir » avec la matière du cours choisie et « Lié au cours du mardi 10h10. » ;
  la date reste à choisir. Pas de « ＋ » si la matière est archivée (les devoirs restent affichés). Une autre
  matière choisie : avertissement, devoir enregistré sans lien (jamais de lien vers un cours d'une autre matière).
- **D12** : la feuille d'un devoir lié (depuis la fiche ou l'onglet Devoirs) indique son cours ; choisir une autre
  matière affiche « … le devoir ne sera plus lié à ce cours. » ; revenir à la matière du cours retire
  l'avertissement. Enregistrement : `updateHomework` (lien retiré, `expectedRev`, contrôle d'intégrité du dépôt).
- **D13** : changer la matière d'un cours qui a des devoirs liés (faits compris) ouvre d'abord une confirmation
  (« Devoirs liés à ce cours : N. Ils restent dans tes devoirs, en …, mais ne seront plus liés à ce cours… ») ;
  « Annuler » revient au formulaire sans rien écrire. Sans devoir lié : aucun avertissement. Complément de données :
  `saveCourseChangingDay` (jour ET matière changés ensemble) retire aussi les liens, dans sa transaction ; sans
  cela, ce cas était refusé par le contrôle d'intégrité.
- **Complément demandé à la relecture : « Annuler » rétablit aussi les liens** (`CourseChange`, `undoCourseChange`).
  - Une modification qui retire des liens (matière changée) ou des exceptions (jour changé) renvoie un
    `CourseChange` : le cours d'avant, les exceptions retirées, et chaque devoir détaché TEL QUE le retrait l'a
    laissé (avec sa version `rev`). Gardé en mémoire le temps du message, comme l'ancien changement de jour : le
    journal des suppressions n'est pas utilisé (une entrée « detach » hors suppression serait relue par une
    restauration ultérieure du devoir comme sa dernière suppression).
  - « Annuler », en UNE transaction : le cours reprend ses champs d'avant (matière comprise ; refusé s'il a changé
    entre-temps), ses exceptions reviennent, un enseignant créé repart à la corbeille, puis chaque devoir retrouve
    son lien seulement s'il a encore la même version. Toute écriture (texte, « fait », suppression, restauration,
    autre onglet, même milliseconde, réécriture à la même date) change `rev` : le devoir est laissé tel quel.
    Un échec à n'importe quelle étape n'écrit rien.
  - Messages : « Cours de … modifié. Liens retirés : N. » (avec « Retirés de l'ancien jour : N. » si le jour change
    aussi), avec « Annuler » ; puis « Modification annulée. Liens rétablis : N. », ou, si des devoirs ont changé,
    « … Devoirs modifiés entre-temps, laissés tels quels sans lien : N. ». Aucun lien retiré : message d'avant, sans
    « Annuler » ; changement de jour seul : comportement d'avant.
  - Format de la base et des sauvegardes inchangé.
- **D14** : inchangé (3.4.4a) ; vérifié par l'interface : supprimer le cours puis « Annuler » ramène le devoir dans la
  fiche, lien compris.
- **D15** : rien dans la vue jour.

**Tests du complément** : 1 605 tests Vitest au total (+ 11) : 9 sur les actions, qui remplacent l'ancien test « jour et
matière, liens non rétablis » (matière seule, rien à annuler,
jour et matière avec enseignant créé ; devoirs modifiés, faits, supprimés, supprimés puis restaurés ; autre onglet ;
même milliseconde et réécriture à la même date ; cours modifié ou supprimé entre-temps ; échec sur le cours, échec
au deuxième lien après un premier lien écrit, échec en remettant une exception), 3 sur l'interface (« Annuler »
partiel, refusé, jour et matière ensemble) et 2 tests existants complétés ; e2e : « Annuler » par un vrai toucher puis
rechargement ; axe : message avec « Annuler » et résultat.

**Tests de 3.4.4b** : 1 594 tests Vitest (1 576 avant, + 18) : 17 sur l'interface (`CourseHomework.test.tsx` : D9 sans
doublon ni devoir fait, d'une autre matière ou lié à un autre cours ; matière archivée ; « Fait », « Annuler »,
refus ; ajout lié, autre matière, abandon ; modification, changement de matière d'un devoir, suppression et
« Annuler » ; onglet Devoirs ; D13 avec « Annuler », refus et cours sans devoir ; suppression du cours puis
« Annuler »), 1 sur le changement de jour et de matière ensemble. e2e : 3 scénarios au format téléphone
(`course-homework.spec.ts` : vrais touchers sur « Annuler », zone tactile du « ＋ », pas de défilement horizontal,
rechargement) ; axe : fiche avec devoirs, message, feuille d'un devoir lié, avertissements (clair et sombre).

### 3.4.5 — Vérification finale de l'étape Devoirs (en attente de validation)

Aucune nouvelle fonctionnalité. Nouveau scénario e2e `homework-final.spec.ts` (iPhone 13, heure de Genève),
entièrement par l'interface, qui enchaîne les sous-étapes 3.4.1 à 3.4.4 pour détecter les régressions entre elles :

- **Parcours complet** : deux cours ajoutés ; devoirs ajoutés depuis l'onglet Devoirs (« Prochain cours » tiré de
  l'horaire, priorités haute et basse) et depuis la fiche d'un cours (lié, date « Autre ») ; groupes et pastille ;
  date passée acceptée avec avertissement, classée « En retard » ; « Fait », « Annuler », puis fait ; filtres de
  statut et de matière (adresse) ; feuille d'un devoir lié ; suppression puis « Annuler » (lien gardé) ;
  rechargement. Puis **sauvegarde** : export (contenu du fichier comparé à la base), changements après l'export
  (matière du cours changée : lien retiré ; devoir supprimé), restauration avec aperçu (« Devoirs 3 2 ») : devoirs,
  liens, « fait », priorités et dates reviennent exactement, et la fiche montre de nouveau le devoir lié ; retour
  aux données d'avant par la copie de sécurité, gardé après rechargement. Aucune erreur JavaScript.
- **Hors ligne** (application servie par le service worker, réseau coupé) : fiche d'un cours, deux devoirs liés
  ajoutés, « Fait » ; suppression du cours puis « Annuler » (liens revenus) ; matière changée puis « Annuler »
  (« Liens rétablis : 2 ») ; tout est gardé après rechargement hors ligne.
- **Affichage sur téléphone** (vérification ponctuelle, non gardée comme test) : texte de 500 caractères et mot de
  plus de 100 lettres sans espace dans l'onglet Devoirs, la fiche et la feuille : aucun défilement horizontal (seule
  la rangée des pastilles de matière défile, comme prévu) ; texte agrandi à 200 % : la fiche se replie correctement.
- **Accessibilité** : axe (WCAG 2.1 A et AA), thèmes clair et sombre, déjà en place pour chaque écran des devoirs
  (liste, filtres, « Faits », message, feuille vide, avec erreurs, remplie, date passée, modification,
  confirmations, fiche avec devoirs et message, feuille d'un devoir lié, avertissements, message « Liens retirés »
  et résultat de « Annuler ») : aucune violation.
- **Périmètre** : aucun fichier modifié hors de `agendo-app/` et `app/` pendant l'étape 3.4 (ancienne application
  et maquettes intactes) ; format de la base et des sauvegardes inchangé.

**Problèmes détectés** :
- **Filtres : deux choix rapides (corrigé).** Vérifié à la demande, avec un élève simulé sur téléphone lent : le
  second choix partait de l'état d'avant le premier (React Router applique le changement d'adresse en transition,
  `startTransition`), et le premier était perdu, dans l'adresse comme à l'écran (`status=done&subject=…` au lieu de
  `status=all&subject=…`). Mesures (iPhone 13 émulé, 40 devoirs, « Tous » puis « Mathématiques ») : processeur
  normal, perte à 0 ms d'écart ; processeur ×4 et ×6 (téléphone d'entrée de gamme), pertes jusqu'à 16 ms ; jamais à
  50 ms et plus. Rare pour un humain, mais possible. Correction minimale dans `HomeworkPage.tsx` : le dernier filtre
  demandé est gardé (`useRef`) tant que l'adresse ne l'a pas rattrapé, et chaque choix ne change que sa partie
  (statut ou matière) ; « Voir tous les devoirs à faire » remplace tout ; effacé dès que l'adresse change (filtre
  appliqué, retour arrière, lien depuis une fiche de cours). Adresse toujours seule source du filtre affiché,
  `replace` inchangé, matière inconnue toujours ignorée. Tests : 2 unitaires (deux choix dans la même image,
  dans les deux ordres, puis remise à zéro ; adresse changée autrement entre deux choix), 1 e2e (processeur ×6,
  choix dans la même tâche puis trois paires de vrais touchers sans attente) ; le test unitaire et l'e2e
  **échouent sans la correction** (vérifié) et passent avec. Le contournement du scénario final est retiré.
- « Annuler la restauration » n'est proposé que tant que la page Sauvegarde reste ouverte (comportement validé en
  3.2) ; après l'avoir quittée, on revient en arrière par la copie de sécurité, qui est gardée.

**Bilan des tests de l'étape 3.4** : 1 607 tests Vitest (1 424 à la fin de 3.3, + 183), 81 fichiers, couverture
complète respectée ; 68 tests e2e (46 à la fin de 3.3, + 22), 9 fichiers ; `npm audit` sans vulnérabilité ; build
reproductible.
