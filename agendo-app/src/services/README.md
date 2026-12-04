# services

Services métier, au-dessus du domaine, du moteur et des profils.
Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

## `queries/` — requêtes métier (étape 2.6)

Fonctions **pures** sur un `Dataset` (instantané validé, lu en UNE transaction par
`ReadyDatabase.readDataset()`). Elles ne lisent jamais l'horloge : la date et l'heure
sont toujours passées en paramètre (règle ESLint : ni `Date.now`, ni `new Date`, ni accès
à Dexie, au DOM ou au stockage). Elles ne modifient rien.

| Fonction | Rôle |
|---|---|
| `daySchedule(data, date)` | Horaire d'un jour : hors année, vacances, ou cours du jour (semaines A/B avec corrections datées, période de validité, cours déplacés et annulés). Les cours annulés restent affichés et marqués. Cours déplacé vers un autre jour : « movedAway » au jour d'origine, « movedHere » au nouveau jour (même samedi, dimanche ou vacances), seulement si la séance d'origine a lieu. Semaine A/B inconnue : cours A et B gardés et marqués incertains, jamais devinés. |
| `sessionOn(data, course, date)` | La séance habituelle d'un cours a-t-elle lieu ce jour-là (« yes », « unknown » si A/B inconnue, sinon undefined) |
| `nextCourse(data, subjectId, now, horizon = 120 j)` | Prochain cours d'une matière (ni annulé, ni parti un autre jour ; déplacé ici compris), commençant strictement après `now`. Vacances sautées (sauf cours qui y est déplacé). |
| `homeworkByDueDate(data, today, { includeDone })` | Devoirs groupés par échéance (en retard, aujourd'hui, demain, cette semaine jusqu'au dimanche, plus tard), triés par priorité puis création. Matière supprimée : le devoir reste visible, sans matière. `dueKindOf(date, today)` : groupe d'une date limite ; `DUE_KINDS` : ordre des groupes (étape 3.4). |
| `yearAverages(data, yearId, rules)` | Moyennes de période, annuelles et générale d'une année, par le moteur, avec les règles effectives. Notes invalides rendues dans `rejectedGrades` (jamais d'échec). Règles « à confirmer » rendues dans `unconfirmedRules` pour être affichées. |
| `subjectAverages(...)` | Moyennes d'une seule matière. |
| `isCounted(subject, official)` | Une matière compte-t-elle dans la moyenne générale ? |

## `backup/` — lecture des fichiers de sauvegarde (étape 2.7)

Aucune écriture ici (règle ESLint : ni Dexie, ni `src/db`) : l'écriture est dans `src/db/backup.ts`.

| Fonction | Rôle |
|---|---|
| `readBackupFile(file)` | Refuse un fichier de plus de 5 Mo **sans le lire** ; `Blob.text()` ou `FileReader` |
| `parseBackupText(text)` | Taille → `JSON.parse` → format (Agendo, export brut, ancienne app, inconnu) → migrations de format (1 → 2 stricte : `migrateFormat1To2`) → Zod → doublons. Ne lève jamais d'erreur : un code par refus |
| `migrateFormat(raw)` | Fait passer un ancien format par chaque migration (`FORMAT_MIGRATIONS`) |
| `previewBackup(parsed, current)` | Aperçu : éléments du fichier, éléments remplacés, incohérences |
| `serializeBackup(backup)` | Texte du fichier ; un export plus gros que la limite d'import est produit quand même et signalé |
| `backupFileName(date)` | `agendo-AAAA-MM-JJ.json` |

Codes de refus : `tooLarge`, `empty`, `unreadable`, `invalidJson`, `unknownFormat`, `legacyApp`
(sauvegarde de l'ancienne app : import prévu plus tard), `rawExport`, `newerFormat`,
`invalidFormatVersion`, `migrationMissing`, `invalidContent`, `duplicateIds`.

`messages.ts` : `exportWarnings`, `importWarnings`, `warningMessage`, `parseErrorMessage` (codes
stables, messages clairs dans les fichiers de langues, clés `backup.warning.*` et `backup.refused.*`
depuis l'étape 3.2).

### Parcours dans l'interface (Réglages → Sauvegarde, fait à l'étape 3.2 : `src/features/backup/`)

**Exporter** : « Exporter mes données » → `exportBackup()` → `serializeBackup()` →
avertissements (`plainText` toujours ; `quarantinedNotIncluded`, `exportHasIntegrityIssues`,
`exceedsImportLimit` selon le cas) → téléchargement de `agendo-AAAA-MM-JJ.json` (feuille de partage
sur iPhone : « Enregistrer dans Fichiers ») → `lastBackupAt` mis à jour.

**Restaurer** : « Restaurer une sauvegarde » → choix du fichier → `readBackupFile()` (refus :
`parseErrorMessage`) → aperçu (`previewBackup`, `importWarnings`, `roomForImport`) →
confirmation ; s'il y a des incohérences, une seconde confirmation explicite qui transmet
`allowIntegrityIssues: { acknowledgedCount }` → `importBackup()` → « Annuler la restauration »
proposé (`restoreSnapshot`).

**Copies de sécurité** : liste (`listSnapshots`) et restauration ; une copie d'avant migration est
affichée comme non restaurable.

## `storage-health.ts` — santé du stockage

- `checkStorageHealth()` : place utilisée, quota, niveau (`ok`, `warning` dès 80 %, `critical` dès 95 %),
  stockage persistant ; « inconnu » si le navigateur ne fournit pas l'information.
- `requestPersistentStorage()` : `granted`, `alreadyPersisted`, `denied`, `unsupported`.
- `roomForImport()` : place pour la copie de sécurité ET les nouvelles données.
- `isBackupReminderDue()` : rappel d'export après 30 jours (jamais sans données).

Aucune de ces fonctions ne lève d'erreur.

## Règles appliquées

- **Collège de Genève** : disciplines à poids égal dans la moyenne générale (RGymCG, art. 22, vérifié).
- **ECG** (RECG, art. 14, 17, 20) et **École de commerce** (RCFPCom, art. 21) : règles séparées,
  toutes « à confirmer ». Le commerce pondère les disciplines par `Subject.generalAverageWeight`
  (1 par défaut) ; les coefficients relèvent des dispositions internes et ne sont pas inventés.
- Exclusion de la moyenne générale : si la liste d'exclusion du profil est **vérifiée**, elle seule
  décide ; sinon le choix de l'élève (`countsInGeneralAverage`) et la liste du profil s'appliquent.
- Restauration : restaurer un devoir ne change pas son lien ; annuler la suppression d'un cours rétablit le lien des devoirs restés intacts (`db/README.md`, étape 3.4.4).
- Réglages propres à l'appareil : hors de `changesSince()` (lus ici seulement pour la semaine A/B).
