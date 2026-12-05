# domain

Modèle de données d'Agendo, **sans React, sans stockage ni interface** (règle ESLint).
Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

| Fichier | Rôle |
|---|---|
| `schemas/common.ts` | Types de base marqués (Zod) : `Id`, `LocalDate`, `LocalTime`, `Timestamp`, `Centi`, `Color`, `Icon`, `WeekPattern` |
| `ids.ts` | Création d'identifiants UUID v4 |
| `dates.ts` | Dates locales sans fuseau, jours de la semaine, semaines A/B, périodes de dates (bornes incluses) |
| `display-date.ts` | Affichage et saisie au format suisse `JJ.MM.AAAA` (jour toujours en premier, date impossible refusée) ; la base garde `AAAA-MM-JJ` |
| `times.ts` | Heures `HH:mm`, créneaux `[début, fin)`, détection des chevauchements |
| `display-time.ts` | Heures affichées et saisies sur 24 h « 8h15 » (« 8:15 », « 815 » acceptés), jamais AM/PM |
| `centi.ts` | Saisie et affichage exacts des centièmes (aucun nombre à virgule) |
| `schemas/sync.ts` | Champs de suivi communs (`id`, `createdAt`, `updatedAt`, `rev`, `updatedBy`, `deletedAt`) |
| `schemas/academic.ts` | Années scolaires, périodes d'enseignement (nombre libre), vacances |
| `schemas/subject.ts` | Matières et enseignants (archivage au lieu de suppression) |
| `schemas/course.ts` | Cours de l'horaire et exceptions d'un jour (annulé, déplacé) |
| `schemas/homework.ts` · `assessment.ts` · `grade.ts` | Devoirs ; évaluations et chapitres ; notes et objectifs |
| `schemas/student.ts` · `settings.ts` | Profil de l'élève (prénom facultatif depuis 3.1), horaires des périodes de la journée ; réglages |
| `schemas/grading.ts` | Forme des règles de calcul (`GradingRules`) : échelle, arrondis, agrégation — sans aucune valeur par défaut |
| `schemas/backup.ts` | Format des fichiers de sauvegarde (`formatVersion`), journal des suppressions, limites contre les fichiers piégés |
| `backup.ts` | Contrôle d'un contenu de sauvegarde (doublons bloquants, incohérences signalées), résumés |
| `dataset.ts` | Forme du jeu de données complet (collections) |
| `relations.ts` | Vérification des relations : références, doublons, cohérences entre collections |
| `deletion.ts` | Plan de suppression : bloquer, archiver, supprimer en cascade ou détacher ; liens à rétablir quand on annule la suppression d'un cours (`planCourseRelinks`, prudent : devoirs restés intacts seulement) |

Règle : une valeur marquée (`LocalDate`, `Color`…) ne s'obtient **que par validation**.
Toute donnée venue de l'extérieur passe donc par un schéma avant d'être utilisée.

Suppressions : toujours **douces** (`deletedAt`). Un parent encore utilisé (matière,
enseignant, année, période) n'est jamais supprimé ; une matière ou un enseignant
s'**archive**. Les données supprimées sont gardées telles quelles pour l'historique.

Aucune règle scolaire cantonale (échelle, nombre de périodes, arrondis) n'est écrite ici :
elles viennent des profils (étape 2.4).
