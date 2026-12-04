# db

Stockage local (Dexie 4 sur IndexedDB). **Seuls les fichiers de ce dossier importent Dexie**
(règle ESLint). Tout reste sur l'appareil.
Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

## Fichiers

| Fichier | Rôle |
|---|---|
| `open.ts` | `openAgendoDatabase()` : base prête, ou **mode secours** (ne lève jamais d'erreur) |
| `database.ts` | Classe Dexie, tables déclarées |
| `schema.ts` | Tables, schéma Zod de chaque table synchronisée, formes des tables techniques |
| `errors.ts` | `RepositoryError` et ses codes stables (`validation`, `integrity`, `conflict`, `inUse`, `storageFull`…) |
| `migrations/` | Versions de la base (1, puis 2 à l'étape 3.3 : mêmes tables, aucune transformation) ; v1 figée par un test ; copie avant migration, restaurable si aucune version intermédiaire ne transforme les données (`snapshotRestorable`) ; `migrateRecords` |
| `repositories/` | Un dépôt par entité (`base.ts` : écritures validées communes) |
| `context.ts` | Transaction unique `write()`, horloge monotone `nextStamp()`, `onCommit` après chaque écriture validée |
| `subscriptions.ts` | `createChangeHub()` : prévient les écrans après chaque écriture validée, dans cet onglet et les autres (`BroadcastChannel`, message sans donnée) |
| `dataset-io.ts` | Lecture validée, garde d'intégrité des écritures |
| `changes.ts` | `changesSince()` pour la synchronisation future (aucun serveur branché) |
| `maintenance.ts` | Effacement définitif après 30 jours minimum, journalisé |
| `quarantine.ts` | Données illisibles mises de côté au démarrage (jamais effacées) |
| `rescue.ts` | Lecture brute d'IndexedDB et effacement, sans Dexie ni schémas |
| `backup.ts` | Export complet, remplacement tout-ou-rien après copie de sécurité, copies listées et restaurables |

## Chaque écriture

Dans **une seule transaction** (tout ou rien) : préconditions (existence, révision attendue)
→ champs de suivi (`id`, `createdAt`, `updatedAt`, `rev`, `updatedBy`) → **validation Zod** →
**garde d'intégrité** (une écriture ne peut pas créer de nouvelle incohérence : référence cassée,
doublon, chevauchement…) → écriture et journal.

Les champs de suivi ne peuvent pas être fournis par l'appelant. Une modification sans changement
réel n'écrit rien. `expectedRev` empêche d'écraser une modification faite entre-temps.
Plusieurs opérations peuvent être groupées avec `transaction()`.

Après validation de la transaction la plus externe (jamais avant, jamais en cas d'échec), les
abonnés de `ReadyDatabase.subscribe()` sont prévenus une fois : l'interface relit alors les données
(`src/app/live.ts`). Un abonné en erreur ne fait jamais passer une écriture réussie pour un échec.

## Année et périodes en une fois (étape 3.1)

`repositories/years.ts` : `savePlan(plan)` crée ou modifie une année ET toutes ses périodes dans une
seule transaction ; l'intégrité est contrôlée sur l'état final (des dates décalées ensemble ne
passent jamais par un chevauchement intermédiaire).
- Une période existante garde son identifiant, donc ses notes, et son poids ; elle est renumérotée
  dans l'ordre donné. Une nouvelle période reçoit un poids de 100.
- Une période retirée est supprimée en douceur et journalisée. Si elle contient des notes, tout est
  refusé avec le code `inUse` (les identifiants des périodes concernées sont dans `details`) : rien
  n'est écrit.
- Aucun changement réel : rien n'est écrit.

## Suppressions

- **Douces** (`deletedAt`), avec la cascade prévue par `domain/deletion.ts`, ou **bloquées**
  (l'archivage est proposé pour une matière ou un enseignant).
- **Journal** (`deletionLog`) : suppression, détachement, restauration, effacement définitif,
  regroupés par opération (`batchId`).
- **Restauration** : la cible d'une cascade revient avec ce qui est parti avec elle. Les champs
  détachés restent vides, sauf le lien devoir → cours quand on annule la suppression d'un cours
  (étape 3.4.4, D14) : il est rétabli pour chaque devoir resté **exactement** tel que la
  suppression l'a laissé (`domain/deletion.ts`, `planCourseRelinks`). Informations utilisées : les
  entrées « detach » du journal (devoir, champ, date de l'écriture ; l'ancienne valeur est le cours,
  racine de la suppression). Un devoir modifié depuis (sa date de modification n'est plus celle de
  la suppression : chaque écriture prend une date strictement croissante), supprimé, déjà relié, ou
  dont la matière est supprimée, archivée ou différente n'est pas touché. Contrôle supplémentaire
  de l'appareil : le cours est lu **tel qu'il est supprimé** (état d'avant la restauration) ; la
  suppression n'est « attestée » que si sa dernière révision est la suppression elle-même
  (`updatedAt === deletedAt ===` date du journal), donc son `updatedBy` désigne l'appareil qui a
  **supprimé** (et non le dernier appareil qui l'avait modifié avant). Le devoir doit porter ce même
  `updatedBy`. Sinon (`unverified`, `otherDevice`) : laissé tel quel. Le tout dans **une**
  transaction : un échec n'enregistre rien. Aucun nouveau champ ni type d'entrée au journal
  (« restore » avec `field`) : format des sauvegardes inchangé. Refusée si elle créerait une
  incohérence.
- **Règle des dates (`nextStamp()`)** : **toute** écriture qui fixe une date (`createdAt`, `updatedAt`,
  `deletedAt`, `at` du journal…), migrations futures comprises, doit l'obtenir par `nextStamp(ctx)`
  dans la transaction `write()`. La date est strictement croissante sur la base, même dans la même
  milliseconde, d'un onglet à l'autre (IndexedDB exécute une transaction lecture-écriture à la fois)
  ou si l'horloge de l'appareil recule ; un import avance l'horloge au-delà des données importées.
  La détection « modifié entre-temps » de la restauration repose sur cette règle : une écriture qui
  la contournerait (date réutilisée ou fabriquée) pourrait passer pour « non modifiée ». Limite
  connue : entre **appareils** (future synchronisation), deux horloges indépendantes peuvent produire
  la même date ; le contrôle `updatedBy` le couvre en partie, et un contrôle de version (`rev` du
  devoir inscrit au journal, format v3) est une **condition préalable** au lot de synchronisation.
- **Effacement définitif** : seulement après `MIN_RETENTION_DAYS` (30 jours), journalisé pour
  que `changesSince()` le signale.

## Sauvegarde et restauration (étape 2.7)

- **Export** (`exportBackup`) : une transaction en lecture seule. Tout est inclus : éléments
  supprimés (corbeille), journal des suppressions, profil, réglages. Les incohérences et le nombre
  d'éléments en quarantaine sont rendus avec le fichier (ils ne sont jamais cachés ; la quarantaine
  reste récupérable par l'export brut).
- **Import** (`importBackup`) et **restauration d'une copie** (`restoreSnapshot`) : une seule
  transaction : revalidation Zod du contenu → contrôle (doublons toujours refusés ; incohérences
  refusées par défaut ; acceptées seulement avec `allowIntegrityIssues: { acknowledgedCount }`, donné après l'avertissement et égal au nombre réel d'incohérences, sinon refus) → **copie des données actuelles** dans `snapshots` →
  remplacement → horloge avancée au-delà des données importées. Une erreur à n'importe quelle étape
  (fichier refusé, stockage plein, panne) annule tout : les données d'avant restent intactes.
- **Réglages** : ceux du fichier remplacent ceux de l'appareil, mais l'identifiant d'appareil est
  toujours celui de CET appareil. Fichier sans réglages : ceux de l'appareil sont gardés (l'année
  affichée est retirée si elle n'existe pas dans les données importées).
- **Copies de sécurité** : les 3 plus récentes (migration, import, restauration confondus).
  Une copie prise avant une migration a l'ancienne structure : listée, non restaurable
  (`incompatible`), mais présente dans l'export brut du mode secours.
- Les règles officielles des profils ne sont **jamais** dans une sauvegarde : elles sont relues
  depuis les profils (les règles ECG et Commerce restent « à confirmer »).

## Protection contre la perte de données

| Risque | Protection |
|---|---|
| Objet invalide ou piégé | Validation Zod avant chaque écriture et à chaque lecture |
| Écriture à moitié faite | Transaction unique, annulée entièrement en cas d'erreur |
| Deux écrans modifient la même donnée | `expectedRev` → erreur `conflict` |
| Suppression par erreur | Suppression douce, restauration, effacement définitif après 30 jours |
| Donnée abîmée dans la base | Quarantaine (contenu d'origine gardé), l'app démarre quand même |
| Migration ratée | Copie complète avant migration (3 gardées) ; IndexedDB annule tout : base intacte |
| Base d'une version plus récente | Détectée (Dexie 4 l'ouvrirait sans erreur) → mode secours, rien n'est écrit |
| Base illisible | Mode secours : export brut d'abord ; la réinitialisation exige cet export |
| Stockage plein | Erreur `storageFull`, rien n'est écrit (import compris : anciennes données intactes) |
| Import d'un mauvais fichier | Validation complète, aperçu, copie de sécurité avant remplacement, annulation possible |
| Fichier piégé | Taille limitée (5 Mo), objets stricts, limites de nombre, `__proto__` refusé, jamais d'`eval` |

## Ajouter une version

Ne jamais modifier `V1_STORES` ni une migration publiée. Ajouter `{ version: n, stores, upgrade }`
à `MIGRATIONS`, utiliser `migrateRecords()` (validation par les schémas de la version n), et
écrire le test de migration à partir d'une base de la version n-1.
