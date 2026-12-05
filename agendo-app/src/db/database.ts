/* =========================================================
   Base locale Dexie (IndexedDB)

   Seuls les fichiers de src/db parlent à Dexie. L'interface passe par
   les dépôts (repositories), qui valident tout avant d'écrire.
   ========================================================= */
import { Dexie, type Table } from "dexie";
import { DEFAULT_DB_NAME, type DeletionLogEntry, type MetaRow, type QuarantineEntry, type SettingsRow, type SnapshotEntry, type StoredRecord } from "./schema";
import { MIGRATIONS, applyMigrations, type Migration } from "./migrations";
import { systemNow } from "./context";

export interface DatabaseOptions {
  /** Nom de la base (« agendo » par défaut ; un autre nom pour les tests). */
  name?: string;
  /** Fabrique IndexedDB (celle du navigateur par défaut ; fake-indexeddb en test). */
  indexedDB?: IDBFactory;
  IDBKeyRange?: typeof IDBKeyRange;
  /** Versions déclarées (toutes les migrations publiées par défaut). */
  migrations?: readonly Migration[];
  /** Horloge (injectable pour des tests reproductibles). */
  now?: () => Date;
}

export class AgendoDatabase extends Dexie {
  declare meta: Table<MetaRow, string>;
  declare settings: Table<SettingsRow, string>;
  declare profile: Table<StoredRecord, string>;
  declare years: Table<StoredRecord, string>;
  declare periods: Table<StoredRecord, string>;
  declare holidays: Table<StoredRecord, string>;
  declare teachers: Table<StoredRecord, string>;
  declare subjects: Table<StoredRecord, string>;
  declare courses: Table<StoredRecord, string>;
  declare courseExceptions: Table<StoredRecord, string>;
  declare homework: Table<StoredRecord, string>;
  declare assessments: Table<StoredRecord, string>;
  declare grades: Table<StoredRecord, string>;
  declare goals: Table<StoredRecord, string>;
  declare lessonSlotSets: Table<StoredRecord, string>;
  declare deletionLog: Table<DeletionLogEntry, string>;
  declare quarantine: Table<QuarantineEntry, string>;
  declare snapshots: Table<SnapshotEntry, string>;

  constructor(options: DatabaseOptions = {}) {
    super(options.name ?? DEFAULT_DB_NAME, {
      // Pas d'ouverture implicite : les erreurs d'ouverture passent par openAgendoDatabase (mode secours)
      autoOpen: false,
      ...(options.indexedDB === undefined ? {} : { indexedDB: options.indexedDB }),
      ...(options.IDBKeyRange === undefined ? {} : { IDBKeyRange: options.IDBKeyRange }),
    });
    this.migrations = options.migrations ?? MIGRATIONS;
    applyMigrations(this, this.migrations, options.now ?? systemNow);
  }

  /** Versions déclarées : servent aussi à savoir si une ancienne copie de sécurité est restaurable. */
  readonly migrations: readonly Migration[];
}
