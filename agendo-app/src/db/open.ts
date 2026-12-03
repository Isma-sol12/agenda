/* =========================================================
   Ouverture de la base, ou mode secours

   openAgendoDatabase() ne lève jamais d'erreur. Elle renvoie :
   - « ready » : base ouverte, données invalides mises en quarantaine,
     incohérences éventuelles signalées (jamais corrigées en silence) ;
   - « rescue » : base illisible. Rien n'est effacé. L'interface propose
     d'abord « Télécharger les données brutes », puis « Réinitialiser » ;
     la réinitialisation EXIGE l'export brut (preuve que les données ont
     été sauvées).
   ========================================================= */
import type { Dataset } from "../domain/dataset";
import { checkIntegrity, type IntegrityIssue } from "../domain/relations";
import { IdSchema, type Id, type Timestamp } from "../domain/schemas/common";
import { newId } from "../domain/ids";
import type { BackupContent } from "../domain/schemas/backup";
import { exportBackup, listSnapshots, replaceAllData, restoreSnapshot, type ExportResult, type ReplaceOptions, type ReplaceResult, type SnapshotSummary } from "./backup";
import { changesSince, type ChangeSet, type PurgedRecord } from "./changes";
import { read, systemNow, write, type DbContext } from "./context";
import { AgendoDatabase, type DatabaseOptions } from "./database";
import { MIGRATIONS, latestVersion } from "./migrations";
import { loadDataset } from "./dataset-io";
import { purgeDeleted } from "./maintenance";
import { quarantineInvalidRecords } from "./quarantine";
import { createRepositories, type Repositories } from "./repositories";
import { createChangeHub } from "./subscriptions";
import { deleteDatabase, exportRawDatabase, type RawExport } from "./rescue";
import { DEFAULT_DB_NAME, type QuarantineEntry } from "./schema";

export type RescueReason =
  | "unavailable" // IndexedDB absent ou refusé (navigation privée, réglage du navigateur)
  | "newerVersion" // base écrite par une version plus récente de l'app
  | "migrationFailed" // la migration a échoué : base restée dans sa version précédente
  | "openFailed"; // base abîmée ou illisible

export interface ReadyDatabase {
  status: "ready";
  ctx: DbContext;
  repositories: Repositories;
  /** Données illisibles mises de côté à cette ouverture. */
  quarantined: QuarantineEntry[];
  /** Incohérences présentes dans les données (signalées, pas corrigées). */
  integrityIssues: IntegrityIssue[];
  /** Toutes les données, validées, lues dans UNE transaction (pour les requêtes métier). */
  readDataset(): Promise<Dataset>;
  changesSince(since?: Timestamp): Promise<ChangeSet>;
  /** Sauvegarde complète (lecture seule). */
  exportBackup(): Promise<ExportResult>;
  /** Remplace toutes les données par celles d'une sauvegarde validée, après une copie de sécurité. Tout ou rien. */
  importBackup(content: BackupContent, options?: ReplaceOptions): Promise<ReplaceResult>;
  /** Copies de sécurité (avant migration, import ou restauration). */
  listSnapshots(): Promise<SnapshotSummary[]>;
  /** Remet les données d'une copie de sécurité (les données actuelles sont copiées avant). */
  restoreSnapshot(id: string): Promise<ReplaceResult>;
  purgeDeleted(olderThan: Timestamp): Promise<PurgedRecord[]>;
  /** Prévenu après chaque écriture validée, ici ou dans un autre onglet. Renvoie le désabonnement. */
  subscribe(listener: () => void): () => void;
  /** Exécute plusieurs opérations dans UNE transaction : tout ou rien. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  close(): void;
}

export interface RescueMode {
  status: "rescue";
  reason: RescueReason;
  message: string;
  /** Copie brute de tout ce qui est lisible (undefined si la base n'existe pas ou IndexedDB est absent). */
  exportRawData(): Promise<RawExport | undefined>;
  /** Efface la base. Exige l'export brut de CETTE base. */
  reset(proof: RawExport): Promise<void>;
}

export type OpenResult = ReadyDatabase | RescueMode;

function errorChain(error: unknown): Array<{ name: string; message: string }> {
  const chain: Array<{ name: string; message: string }> = [];
  let current: unknown = error;
  while (typeof current === "object" && current !== null && chain.length < 5) {
    const { name, message, inner } = current as { name?: unknown; message?: unknown; inner?: unknown };
    chain.push({ name: String(name), message: String(message) });
    current = inner;
  }
  return chain;
}

/** Raison du mode secours d'après l'erreur d'ouverture. */
export function classify(error: unknown): RescueReason {
  const names = errorChain(error).map((e) => e.name);
  if (names.includes("VersionError")) return "newerVersion";
  if (names.includes("UpgradeError") || names.includes("MigrationError")) return "migrationFailed";
  return "openFailed";
}

function rescue(reason: RescueReason, error: unknown, factory: IDBFactory | undefined, name: string, now: () => Date): RescueMode {
  return {
    status: "rescue",
    reason,
    message: errorChain(error)
      .map((e) => `${e.name} : ${e.message}`)
      .join(" ← "),
    exportRawData: () => (factory === undefined ? Promise.resolve(undefined) : exportRawDatabase(factory, name, now)),
    reset: async (proof) => {
      if (factory === undefined) throw new Error("IndexedDB indisponible");
      if (proof.format !== "agendo-raw-export" || proof.databaseName !== name) {
        throw new Error("Réinitialisation refusée : exporter d'abord les données brutes de cette base");
      }
      await deleteDatabase(factory, name);
    },
  };
}

/** Identifiant de l'appareil : lu, ou créé à la première ouverture. */
async function initMeta(db: AgendoDatabase, now: () => Date): Promise<Id> {
  return db.transaction("rw", db.meta, async () => {
    const stored = await db.meta.get("deviceId");
    const parsed = IdSchema.safeParse(stored?.value);
    if (parsed.success) return parsed.data;
    // Absent (première ouverture) ou abîmé : nouvel identifiant (l'ancien n'a pas de valeur à garder)
    const deviceId = newId();
    await db.meta.put({ key: "deviceId", value: deviceId });
    if ((await db.meta.get("installedAt")) === undefined) await db.meta.put({ key: "installedAt", value: now().toISOString() });
    return deviceId;
  });
}

export interface OpenOptions extends DatabaseOptions {
  indexedDB?: IDBFactory;
}

export async function openAgendoDatabase(options: OpenOptions = {}): Promise<OpenResult> {
  const name = options.name ?? DEFAULT_DB_NAME;
  const now = options.now ?? systemNow;
  const factory = options.indexedDB ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  if (factory === undefined) return rescue("unavailable", new Error("IndexedDB indisponible"), undefined, name, now);

  const db = new AgendoDatabase({ ...options, name, now, indexedDB: factory });
  try {
    await db.open();
  } catch (error) {
    db.close();
    return rescue(classify(error), error, factory, name, now);
  }
  // Dexie 4 ouvre SANS erreur une base d'une version plus récente (en se comportant comme
  // l'ancienne) : l'app risquerait d'écrire dans des données qu'elle ne comprend pas.
  // On compare donc la version réelle d'IndexedDB (Dexie : version × 10) à la nôtre.
  const installed = db.backendDB().version;
  const supported = latestVersion(options.migrations ?? MIGRATIONS) * 10;
  if (installed > supported) {
    db.close();
    const error = Object.assign(new Error(`base en version ${String(installed / 10)}, app en version ${String(supported / 10)}`), { name: "VersionError" });
    return rescue("newerVersion", error, factory, name, now);
  }
  const hub = createChangeHub(name);
  try {
    const deviceId = await initMeta(db, now);
    const ctx: DbContext = { db, deviceId, now, onCommit: hub.notify };
    const quarantined = await quarantineInvalidRecords(ctx);
    const integrityIssues = checkIntegrity(await read(ctx, () => loadDataset(db)));
    return {
      status: "ready",
      ctx,
      repositories: createRepositories(ctx),
      quarantined,
      integrityIssues,
      readDataset: () => read(ctx, () => loadDataset(db)),
      changesSince: (since) => changesSince(ctx, since),
      exportBackup: () => exportBackup(ctx),
      importBackup: (content, opts) => replaceAllData(ctx, content, "beforeImport", opts),
      listSnapshots: () => listSnapshots(ctx),
      restoreSnapshot: (id) => restoreSnapshot(ctx, id),
      purgeDeleted: (olderThan) => purgeDeleted(ctx, olderThan),
      transaction: (fn) => write(ctx, fn),
      subscribe: (listener) => hub.subscribe(listener),
      close: () => {
        hub.close();
        db.close();
      },
    };
  } catch (error) {
    hub.close();
    db.close();
    return rescue("openFailed", error, factory, name, now);
  }
}
