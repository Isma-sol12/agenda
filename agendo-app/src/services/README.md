# services

Services métier, au-dessus du domaine, du moteur et des profils.

## `queries/` — requêtes métier (étape 2.6)

Fonctions **pures** sur un `Dataset` (instantané validé, lu en UNE transaction par
`ReadyDatabase.readDataset()`). Elles ne lisent jamais l'horloge : la date et l'heure
sont toujours passées en paramètre (règle ESLint : ni `Date.now`, ni `new Date`, ni accès
à Dexie, au DOM ou au stockage). Elles ne modifient rien.

| Fonction | Rôle |
|---|---|
| `daySchedule(data, date)` | Horaire d'un jour : hors année, vacances, ou cours du jour (semaines A/B, période de validité, cours déplacés et annulés). Les cours annulés restent affichés et marqués. Semaine A/B inconnue : cours A et B gardés et marqués incertains, jamais devinés. |
| `nextCourse(data, subjectId, now, horizon = 120 j)` | Prochain cours non annulé d'une matière, commençant strictement après `now`. Vacances sautées. |
| `homeworkByDueDate(data, today, { includeDone })` | Devoirs groupés par échéance (en retard, aujourd'hui, demain, plus tard), triés par priorité puis création. Matière supprimée : le devoir reste visible, sans matière. |
| `yearAverages(data, yearId, rules)` | Moyennes de période, annuelles et générale d'une année, par le moteur, avec les règles effectives. Notes invalides rendues dans `rejectedGrades` (jamais d'échec). Règles « à confirmer » rendues dans `unconfirmedRules` pour être affichées. |
| `subjectAverages(...)` | Moyennes d'une seule matière. |
| `isCounted(subject, official)` | Une matière compte-t-elle dans la moyenne générale ? |

## Règles appliquées

- **Collège de Genève** : disciplines à poids égal dans la moyenne générale (RGymCG, art. 22, vérifié).
- **ECG** (RECG, art. 14, 17, 20) et **École de commerce** (RCFPCom, art. 21) : règles séparées,
  toutes « à confirmer ». Le commerce pondère les disciplines par `Subject.generalAverageWeight`
  (1 par défaut) ; les coefficients relèvent des dispositions internes et ne sont pas inventés.
- Exclusion de la moyenne générale : si la liste d'exclusion du profil est **vérifiée**, elle seule
  décide ; sinon le choix de l'élève (`countsInGeneralAverage`) et la liste du profil s'appliquent.
- Restauration : un devoir restauré ne récupère pas automatiquement son ancien cours.
- Réglages propres à l'appareil : hors de `changesSince()` (lus ici seulement pour la semaine A/B).
