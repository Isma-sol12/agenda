# features

Fonctionnalités métier : composants, hooks et logique d'un écran (voir docs/architecture.md).
Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

## `subjects/` — onglet Matières (étape 2.8 ; composants Néon depuis 3.0 ; modifier et archiver depuis 3.3)

| Fichier | Rôle |
|---|---|
| `SubjectsPage.tsx` | États : ouverture de la base, mode secours, chargement, erreur de lecture (Réessayer), liste vide, grille |
| `AddSubjectForm.tsx` | Feuille du bas : nom, couleur, icône ; saisie gardée en cas d'erreur ; un seul enregistrement à la fois (feuille non fermable pendant l'écriture) |
| `useSubjects.ts` | Lecture et ajout par le **dépôt des matières** (Zod + intégrité + transaction) ; liste relue automatiquement après chaque écriture (`useLiveData`) |
| `subjects.ts` | Couleurs et icônes du catalogue, noms (catalogue traduit ou personnalisé), tri, contrôle du nom, messages d'erreur |
| `EditSubjectForm.tsx` | Feuille « Modifier la matière » (3.3) : nom, couleur, icône, salle habituelle, enseignant·e ; « Archiver la matière » (confirmation) |
| `edit.ts` | Modifier (nom du catalogue gardé traduit s'il n'est pas changé ; enseignant retrouvé ou créé dans la même transaction), archiver, réactiver ; rien n'est supprimé |
| `AppearanceFields.tsx` | Choix de la couleur et de l'icône (boutons radio), partagé avec la configuration ; garde une valeur hors palette |

## `today/` — onglet Aujourd'hui (prototype de décembre 2026)

| Fichier | Rôle |
|---|---|
| `today.ts` | Logique pure : cours restants du jour (annulés et partis un autre jour exclus) et phrase quand il n'y en a plus, devoirs à faire pour aujourd'hui et demain, épreuves à venir |
| `TodayPage.tsx` | Écran `#/` : date, « Salut … », cours du moment et suivant, « À rendre », « Prochaines épreuves », « ＋ » pour un devoir ; les feuilles sont celles des autres onglets |
| `TodayHomework.tsx` | Ligne d'un devoir : « Pour aujourd'hui » ou « Pour demain », « Important », case « Fait » |
| `Today.module.css` | Styles propres à cet écran ; le reste vient de `Schedule.module.css` |

## `assessments/` — épreuves

| Fichier | Rôle |
|---|---|
| `assessment-form.ts` | Jours proposés (trois prochains cours de la matière), contrôles (matière, date non passée), messages d'échec |
| `actions.ts` | Ajouter (coefficient 1) ou modifier (`expectedRev`) par le dépôt des évaluations |
| `AssessmentForm.tsx` | Feuille « Nouvelle épreuve » / « Modifier l'épreuve » ; supprimer en maintenant le bouton (« Annuler » ensuite) |

## `schedule/` — Horaire (étape 3.3 ; présentation validée par Bao en décembre 2026)

| Fichier | Rôle |
|---|---|
| `schedule.ts` | Logique pure : semaine affichée (Lu–Ve, plus Sa/Di s'ils ont des cours, y compris un cours déplacé là), lettre A/B (référence et corrections datées) ou « inconnue », cours du moment / suivants / passés (`splitDay`), cases du matin et de l'après-midi (`dayCells`), dates en toutes lettres, salle et enseignant affichés (déplacement > cours > matière), badges (Annulé, Déplacé, « Déplacé au … », « Déplacé ici (du …) », En cours, « A? semaine inconnue »), avertissements d'un déplacement (vacances, conflit), exceptions présentées avant un changement de jour |
| `slots.ts` | Plages horaires : source honnête (les tiennes, profil **vérifié**, profil **à confirmer**, aucune — jamais inventées), générateur H1…Hn, saisie plage par plage, cours ↔ plages |
| `course-form.ts` | Formulaire d'un cours (plages ou heures libres sur 24 h, semaines A/B/AB, salle, enseignant), avertissement de chevauchement, contrôle d'un déplacement (même jour, ou autre jour de l'année scolaire), messages d'échec (« rien n'a été enregistré ») |
| `actions.ts` | Écritures par les dépôts, en transactions : cours (ajouter, modifier, supprimer, restaurer ; changer sa matière retire, dans la même transaction, le lien des devoirs liés, qui sont gardés avec leur matière), changement de jour avec les exceptions confirmées (matière changée en même temps : liens retirés aussi), `CourseChange` et `undoCourseChange` (« Annuler » en une transaction : champs du cours, exceptions, et liens des devoirs restés à la même version `rev`, jamais écrasés), annulé ou déplacé une date précise (même jour ou autre jour), semaine A/B (référence, corrections datées, retrait, « Annuler »), plages, vacances saisies |
| `useSchedule.ts` | Données de l'horaire (année en cours, matières visibles, enseignants, plages), relues après chaque écriture |
| `SchedulePage.tsx` | Écran `#/schedule` (vue jour ; `?view=week` : vue semaine) : bascule Jour/Semaine, bande des jours, flèches et balayage entre semaines ; suit minuit tant que l'élève n'a pas choisi un autre jour ; avertissements « À vérifier », états vides, panneaux ; feuille d'un devoir ouverte depuis la fiche, qui y ramène avec son message ; messages d'une modification annulable (exceptions et liens retirés) et résultat de « Annuler » (complet ou partiel) |
| `WeekGrid.tsx` | Vue semaine : une colonne par jour, cases égales (matin en haut, après-midi alignée), aujourd'hui en couleur pleine et entouré ; cours à la même heure dans une même case, un bouton chacun ; « annulé » et « déplacé » écrits ; taille des noms mesurée (`fitNames`) |
| `DayView.tsx` | Vue jour : les jours côte à côte, on glisse de l'un à l'autre ; grande carte du cours en cours ou du prochain, puis « Ensuite » et « Déjà passé » |
| `CoursePanels.tsx` | Feuilles d'un cours (fiche, devoir lié, formulaire, déplacement), leurs messages et « Annuler » ; partagées avec Aujourd'hui |
| `CourseDetail.tsx` | Fiche d'un cours : salle, enseignant, horaire, « Devoirs pour ce cours », état du jour ; annuler, déplacer, rétablir, modifier ; supprimer en maintenant le bouton (« Annuler » ensuite) |
| `CourseForm.tsx` | Feuille « Ajouter / Modifier un cours » ; changer la matière d'un cours qui a des devoirs liés : avertissement d'abord (D13), puis « Annuler » proposé dans le message |
| `MoveForm.tsx` | Feuille « Déplacé ce jour-là » : le même jour ou un autre jour (samedi, dimanche compris), nouvel horaire et/ou nouvelle salle, pour UNE séance ; avertissements vacances (case à cocher) et conflit |
| `week-letter.ts` | Logique pure des semaines A/B : portée « à partir de cette semaine » (par défaut) ou « pour toute l'année », corrections datées, semaines de reprise après des vacances et rappel, semaine entièrement en vacances |
| `WeekLetterSheet.tsx` | Choisir si la semaine affichée est A ou B (ou « je ne sais pas »), avec la portée ; « Annuler » dans le message |
| `ScheduleSettingsPage.tsx` | Écran `#/schedule/settings` : semaine A ou B et corrections datées (« Retirer », « Annuler »), plages horaires, vacances (avec « Annuler ») |
| `SlotsEditor.tsx` | Saisie des plages : générateur et lignes H1…Hn |
| `HolidayForm.tsx` | Feuille « Ajouter des vacances » (dates au format suisse, nom facultatif) |
| `SubjectIcon.tsx` | Dessin au trait (Lucide) d'une matière à partir de son emoji ; un emoji sans dessin est affiché tel quel ; les données ne changent pas |
| `subject-color.ts` | Couleur d'une matière adoucie pour l'Horaire (même teinte ; les données ne changent pas) |
| `course-name.ts` | Nom court d'une matière du catalogue dans la vue semaine (« Maths », « Franç. ») ; un nom choisi par l'élève n'est jamais abrégé |
| `Schedule.module.css` | Styles de l'Horaire, de ses feuilles et de ses réglages ; couleurs : jetons `data-look="horaire"` de `src/ui/tokens.css` |

Règles de l'horaire :
- Rien n'est inventé : plages d'un profil non vérifié marquées « à confirmer » ; semaine A/B inconnue tant
  que l'élève ne l'a pas indiquée (cours A et B affichés avec « ? ») ; vacances seulement si saisies.
- Les dates et heures suivent l'heure locale du téléphone (changement d'heure compris) ; l'écran suit
  minuit et se relit au retour dans l'app.
- Un cours supprimé emporte ses exceptions (cascade du dépôt) et peut être restauré par « Annuler ».

## `homework/` — Devoirs (étape 3.4 ; 3.4.1 : logique et écritures ; 3.4.2 : page de liste et pastille ; 3.4.3 : feuille d'ajout et de modification)

| Fichier | Rôle |
|---|---|
| `homework.ts` | Logique pure : groupes des devoirs à faire (En retard, Aujourd'hui, Demain, Cette semaine jusqu'au dimanche, Plus tard ; groupes vides omis), tri (priorité haute → normale → basse, puis date limite la plus proche, création, identifiant), devoirs faits du plus récemment terminé au plus ancien, filtres par statut (à faire, en retard, faits, tous) et par matière, compteurs, **pastille** (devoirs non terminés en retard ou à rendre aujourd'hui, chacun compté une fois), matières proposées (archivées : seulement si elles ont des devoirs, ou pour le devoir qui l'a déjà), filtres dans l'adresse (`?status=…&subject=…`) ; devoirs d'un cours pour sa fiche (`courseHomework` : à faire, liés au cours ou à rendre le jour de la séance sans autre cours, chacun une fois) et devoirs liés à un cours (`linkedHomework`) |
| `homework-form.ts` | Formulaire d'un devoir : valeurs de départ (priorité normale), description nettoyée (retours à la ligne gardés, invisibles retirés, 500 caractères au plus), contrôles (matière active, non archivée pour un nouveau devoir), date passée acceptée avec avertissement, choix rapides « Prochain cours » (horaire réel, jamais inventé) et « Demain », messages d'échec (« rien n'a été enregistré ») |
| `actions.ts` | Écritures par le dépôt des devoirs : ajouter (lié au cours s'il vient de sa fiche), modifier (`expectedRev` ; lien au cours retiré si la matière change), fait / à faire avec « Annuler » exact (la date d'avant revient), supprimer (corbeille) et « Annuler » |
| `useHomework.ts` | Données de l'onglet (tout le jeu de données, validé), relues après chaque écriture, dans cet onglet ou un autre |
| `HomeworkPage.tsx` | Écran `#/homework` : filtres statut (À faire, En retard · n, Faits, Tous) et matière, gardés dans l'adresse ; groupes ; « Fait » d'un toucher avec « Annuler » ; états (ouverture, secours, chargement, erreur avec « Réessayer », aucune matière, aucun devoir, filtre sans résultat avec retour au filtre par défaut, avec « Ajouter un devoir ») ; suit minuit ; bouton flottant « ＋ » (absent si aucune matière ne peut être proposée ; `data-floating-action` : le message temporaire passe au-dessus) ; toucher un devoir le modifie ; messages « ajouté », « modifié », « supprimé » avec « Annuler » |
| `HomeworkForm.tsx` | Feuille « Nouveau devoir » / « Modifier le devoir » : pastilles de matière (radios natifs ; matière du filtre déjà choisie ; matière archivée seulement pour le devoir qui l'a), « À faire » sur plusieurs lignes (compteur dès 400 caractères, texte trop long jamais tronqué), « Pour le » (« Prochain cours » si l'horaire en connaît un et qui suit la matière choisie ensuite, « Demain », « Autre » avec date JJ.MM.AAAA ; rien de choisi d'office ; en modification, carte de la date existante), priorité Haute / Normale / Basse, avertissement de date passée ; depuis la fiche d'un cours : matière choisie et devoir lié au cours ; devoir lié : son cours indiqué, avertissement si une autre matière retire le lien ; erreurs à côté des champs, échec d'écriture affiché dans la feuille (saisie gardée), feuille non fermable et envoi unique pendant l'enregistrement, confirmation avant d'abandonner une saisie modifiée ; « Supprimer le devoir » avec confirmation |
| `SubjectPills.tsx` | Choix de la matière en pastilles, partagé avec le formulaire d'une épreuve |
| `useHomeworkActions.ts` | « Fait », messages et « Annuler » d'un devoir, partagés avec Aujourd'hui |
| `CourseHomework.tsx` | « Devoirs pour ce cours » dans la fiche d'un cours : devoirs à faire liés au cours ou de la matière à rendre ce jour-là, chacun une fois ; lignes de l'onglet Devoirs (« Fait », modifier) ; « ＋ » (pas si la matière est archivée) ; messages et « Annuler » DANS la fiche ; lien vers l'onglet Devoirs filtré |
| `HomeworkRow.tsx` | Ligne d'un devoir : case « Fait » native (44 px), description (bouton « Modifier : … », séparé de la case), matière (archivée signalée), priorité écrite (« ! » haute, « Basse »), date limite (année affichée si elle diffère) ; en retard : date et bord rouges |
| `homework-text.ts` | Extrait court d'une description (première ligne, 40 caractères) pour les messages et noms accessibles |
| `useHomeworkBadge.ts` | Pastille de l'onglet Devoirs (`badgeCount`) : relue après chaque écriture, recalculée à minuit ; 0 si la base n'est pas prête ou illisible |
| `Homework.module.css` | Styles (maquette `agendo/22-devoirs.html`) |

Règles des devoirs :
- Aucune nouvelle version de la base ni du format de sauvegarde : le schéma des devoirs (lot 2) contient
  déjà tout (matière, description, date limite, priorité 1–3, `doneAt`, `courseId`).
- Rien n'est effacé automatiquement : un devoir fait reste dans « Faits » ; une suppression va à la
  corbeille et peut être annulée.

## `setup/` — premier lancement et Réglages (étape 3.1)

| Fichier | Rôle |
|---|---|
| `setup.ts` | Logique pure : choix (cantons, types, établissements, degrés), contrôles (prénom, école, année, périodes), résumé honnête des règles, découpage proposé des périodes, matières du catalogue |
| `save.ts` | `completeSetup()` : tout le premier lancement en **une** transaction ; `updateProfile()` (prénom ou école, le reste du profil gardé, `expectedRev`) ; `setCurrentYear()` ; messages d'erreur |
| `useConfiguration.ts` | Profil, réglages, année affichée et ses périodes, matières, relus après chaque écriture |
| `SetupGate.tsx` | Base prête et configuration non terminée → premier lancement en plein écran ; sinon l'application. Reprend les réponses déjà enregistrées ; applique la langue et le thème enregistrés |
| `Onboarding.tsx` | 6 étapes courtes (prénom facultatif, canton et type, établissement et degré, dates, périodes, matières) ; rien n'est écrit avant « Terminer » |
| `SchoolFields.tsx` | Champs « école » et carte « Ce qu'Agendo sait de ton école » (statuts réels des règles) |
| `YearFields.tsx` | Dates de l'année, nombre de périodes (aucun présélectionné), dates de chaque période |
| `SubjectPicker.tsx` | Matières suggérées et options cochables, personnalisables (nom, couleur, icône) ; matières créées ; jamais de doublon |
| `SettingsPage.tsx` | Réglages : apparence (automatique, clair, sombre), résumé et modification de chaque partie, sans réinitialiser |
| `SettingsSheets.tsx` | Feuilles de modification (prénom, école, année et périodes, ajout de matières) |
| `Setup.module.css` | Styles (maquette `agendo/01-onboarding.html`) |

Règles de la configuration :
- Rien n'est supposé : canton, type, établissement, degré, dates et nombre de périodes sont choisis
  par l'élève. Le libellé de l'année et le découpage égal des périodes sont de simples propositions.
- Aucune règle non vérifiée n'est présentée comme officielle : la carte des règles compte les
  règles vérifiées, à confirmer et laissées au choix ; un canton d'exemple est signalé.
- Les matières du profil sont des suggestions ; une matière déjà présente n'est jamais recréée.
- Tout se corrige ensuite dans Réglages (`#/settings`, bouton d'engrenage de l'onglet Matières) sans
  réinitialiser et sans perdre de matières, cours, devoirs ou notes. Une période qui contient des
  notes ne peut pas être retirée (refus `inUse`, rien n'est écrit).
- Une feuille ouverte dans un formulaire arrête la propagation de son envoi (portail React).

## `backup/` — Sauvegarde dans l'interface (étape 3.2)

| Fichier | Rôle |
|---|---|
| `backup.ts` | Logique pure : lignes de l'aperçu (fichier / appareil), corbeille, résumé d'une copie, date « JJ.MM.AAAA à HH:MM », rappel d'export (30 jours), messages d'échec (« Rien n'a été modifié ») |
| `actions.ts` | `exportData()` (fichier versionné, lecture seule), `markExported()`, `prepareRestore()` (lecture et contrôle du fichier, aperçu, place ; n'écrit rien), `restoreFromFile()` (copie de sécurité + remplacement en UNE transaction), `restoreCopy()` (annuler) |
| `useBackupStatus.ts` | Données, dernier export et copies de sécurité, relus après chaque écriture |
| `BackupPage.tsx` | Écran `#/settings/backup` : exporter, restaurer, « Annuler la restauration », copies de sécurité, protection du stockage |
| `RestorePreview.tsx` | Aperçu avant restauration : origine du fichier, tableau « Ce qui va changer », corbeille, avertissements, accord explicite pour les incohérences |
| `BackupReminder.tsx` | Rappel d'export en haut des onglets (30 jours), « Exporter maintenant » ou « Plus tard » |
| `Backup.module.css` | Styles (cartes Néon, tableau de l'aperçu, rappel) |

Règles de la sauvegarde :
- Export : `agendo-AAAA-MM-JJ.json`, format `agendo-backup` version `formatVersion` ; toutes les collections, la
  corbeille, le journal des suppressions et les réglages (jamais l'identifiant d'appareil ni les règles
  officielles). Le fichier porte `lastBackupAt` = son heure d'export. Téléchargé sur l'appareil, aucun envoi.
- Restauration : fichier lu et contrôlé AVANT toute écriture (taille, JSON, format, version, schéma complet,
  doublons) ; refusé avec un message clair sinon. Aperçu obligatoire ; incohérences acceptées seulement en
  cochant l'accord. Puis UNE transaction : copie de sécurité des données actuelles, remplacement complet ;
  au moindre échec, IndexedDB annule tout (jamais d'état partiel).
- Annuler : remet la copie de sécurité (elle-même précédée d'une copie : rien n'est perdu). Les 3 dernières
  copies sont gardées et listées.
- Rappel : 30 jours après le dernier export ; sans export, 30 jours après la fin du premier lancement ;
  jamais sans données. Protection du stockage : état réel et demande au navigateur.

Règles communes à tous les écrans (lot 3) :
- Composants de `src/ui/components/` (boutons, feuilles, confirmations, états, messages) ; aucun texte
  en dur (i18n).
- Données lues avec `useLiveData()` (src/app/live.ts) : relues seules après chaque écriture.
- Date et heure lues avec `useNow()` / `useToday()` (src/app/clock.tsx), puis passées aux requêtes
  pures de `src/services/queries/` ; jamais `new Date()` dans un écran.
- Après une écriture : message temporaire (`useToast()`), avec « Annuler » quand l'action est
  réversible.

Règles de l'onglet Matières :
- L'interface ne parle jamais à Dexie : `useDatabase()` (src/app/database.tsx) donne les dépôts ;
  la base est ouverte une seule fois au démarrage (main.tsx).
- Le formulaire fait un contrôle de confort (nom vide, 40 caractères) ; la validation qui fait foi
  est celle du dépôt, avant chaque écriture.
- Matières archivées ou supprimées : cachées. Ordre alphabétique (accents compris).
- Une nouvelle matière compte par défaut dans la moyenne générale (déclaration de l'élève) ; les
  règles officielles du profil décident quand elles tranchent.
- Pas encore disponible : modifier, archiver, supprimer une matière, enseignant et salle (étape 3.3).
  Les suggestions du profil scolaire sont proposées au premier lancement et dans Réglages (3.1).
