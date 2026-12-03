/* =========================================================
   Versions de la base et migrations

   Règles (docs/architecture.md §5.1) :
   - une version publiée n'est JAMAIS modifiée (un test fige la v1) ;
   - un changement de structure = une nouvelle version, avec si besoin
     une fonction upgrade() ;
   - avant chaque migration d'une base existante, une copie complète
     des tables est enregistrée (les 3 dernières sont gardées) ;
   - si une migration échoue, IndexedDB annule TOUT : la base reste
     dans sa version précédente, intacte, et l'app passe en mode secours.
   ========================================================= */
import type { Dexie, Table, Transaction } from "dexie";
import type { z } from "zod";
import { newId } from "../../domain/ids";
import { messageOf } from "../errors";
import type { SnapshotEntry } from "../schema";

export interface Migration {
  version: number;
  description: string;
  /** Tables et index de cette version (null : table supprimée). */
  stores: Readonly<Record<string, string | null>>;
  /** Transformation des données existantes (absente pour une simple création d'index). */
  upgrade?: (tx: Transaction) => Promise<void>;
}

/** Version 1 : publiée avec le lot 2. NE JAMAIS MODIFIER (créer une version 2). */
export const V1_STORES = {
  meta: "key",
  settings: "key",
  profile: "id, updatedAt",
  years: "id, updatedAt",
  periods: "id, yearId, [yearId+order], updatedAt",
  holidays: "id, start, updatedAt",
  teachers: "id, updatedAt",
  subjects: "id, catalogKey, updatedAt",
  courses: "id, yearId, subjectId, weekday, updatedAt",
  courseExceptions: "id, courseId, [courseId+date], updatedAt",
  homework: "id, subjectId, courseId, dueDate, updatedAt",
  assessments: "id, subjectId, date, updatedAt",
  grades: "id, subjectId, assessmentId, periodId, [subjectId+periodId], updatedAt",
  goals: "id, yearId, subjectId, updatedAt",
  lessonSlotSets: "id, schoolKey, updatedAt",
  deletionLog: "id, batchId, at, [collection+recordId]",
  quarantine: "id, table, at",
  snapshots: "id, createdAt",
} as const;

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, description: "Création : entités du lot 2, journal des suppressions, quarantaine, copies de sécurité", stores: V1_STORES },
  /*
   * Version 2 (étape 3.3) : mêmes tables, aucune donnée transformée.
   * Nouveaux champs facultatifs : `courseExceptions.newDate` (cours déplacé
   * vers un autre jour) et `settings.weekLetterCorrections` (semaines A/B).
   * Le numéro change pour qu'une version plus ancienne d'Agendo, qui ne
   * connaît pas ces champs, refuse explicitement la base (mode secours
   * « version plus récente ») au lieu de les mettre en quarantaine.
   */
  { version: 2, description: "Cours déplacé vers un autre jour, corrections datées des semaines A/B (champs facultatifs)", stores: V1_STORES },
];

/** Nombre de copies de sécurité gardées. */
export const MAX_SNAPSHOTS = 3;

/** Vérifie la suite des versions : 1, 2, 3… sans trou ni doublon. */
export function assertMigrationChain(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`Migrations : version ${String(i + 1)} attendue, ${String(m.version)} trouvée`);
  });
}

/** Copie toutes les tables (sauf les copies elles-mêmes) avant une migration. */
async function takeSnapshot(tx: Transaction, fromVersion: number, toVersion: number, now: () => Date): Promise<void> {
  const tables: Record<string, unknown[]> = {};
  for (const table of tx.db.tables) {
    if (table.name !== "snapshots") tables[table.name] = await tx.table(table.name).toArray();
  }
  const snapshots = tx.table<SnapshotEntry, string>("snapshots");
  await snapshots.add({ id: newId(), createdAt: now().toISOString(), reason: "migration", fromVersion, toVersion, tables });
  await pruneSnapshots(snapshots);
}

/** Garde seulement les MAX_SNAPSHOTS copies les plus récentes. */
export async function pruneSnapshots(snapshots: Table<SnapshotEntry, string>): Promise<void> {
  const all = await snapshots.orderBy("createdAt").primaryKeys();
  await snapshots.bulkDelete(all.slice(0, Math.max(0, all.length - MAX_SNAPSHOTS)));
}

/** Dernière version déclarée. */
export function latestVersion(migrations: readonly Migration[]): number {
  return migrations.length;
}

/** Déclare toutes les versions sur la base Dexie. */
export function applyMigrations(db: Dexie, migrations: readonly Migration[], now: () => Date): void {
  assertMigrationChain(migrations);
  for (const m of migrations) {
    const version = db.version(m.version).stores(m.stores as Record<string, string | null>);
    // Dexie n'appelle upgrade() que pour une base EXISTANTE plus ancienne (jamais à l'installation)
    if (m.version > 1) {
      version.upgrade(async (tx) => {
        try {
          await takeSnapshot(tx, m.version - 1, m.version, now);
          await m.upgrade?.(tx);
        } catch (error) {
          // Dexie relance l'erreur d'origine telle quelle : on la marque comme erreur de migration
          throw error instanceof MigrationError ? error : new MigrationError(`v${String(m.version)} : ${messageOf(error)}`);
        }
      });
    }
  }
}

/**
 * Une copie de sécurité prise dans une version plus ancienne de la base
 * reste restaurable si AUCUNE version intermédiaire ne transforme les
 * données (pas d'upgrade) ni ne change une table ou un index : ses
 * données ont alors exactement la structure actuelle (elles sont de
 * toute façon revalidées avant d'être remises).
 */
export function snapshotRestorable(fromVersion: number, currentVersion: number, migrations: readonly Migration[]): boolean {
  if (fromVersion === currentVersion) return true;
  if (fromVersion > currentVersion || fromVersion < 1) return false;
  const effective: Record<string, string | null> = {};
  for (const m of migrations) {
    if (m.version > currentVersion) break;
    if (m.version > fromVersion) {
      if (m.upgrade !== undefined) return false;
      if (Object.entries(m.stores).some(([table, def]) => effective[table] !== def)) return false;
    }
    Object.assign(effective, m.stores);
  }
  return true;
}

/** Erreur d'une migration : la base reste dans sa version précédente. */
export class MigrationError extends Error {
  override readonly name = "MigrationError";
}

/**
 * Outil pour les migrations futures : transforme chaque enregistrement
 * d'une table, puis le valide avec le schéma de la NOUVELLE version.
 * Un seul enregistrement invalide fait échouer (et donc annuler) la migration.
 */
export async function migrateRecords(
  tx: Transaction,
  tableName: string,
  schema: z.ZodType,
  transform: (record: Record<string, unknown>) => Record<string, unknown>,
): Promise<void> {
  const table = tx.table<Record<string, unknown>>(tableName);
  const migrated = (await table.toArray()).map((record) => {
    const next = transform(record);
    const parsed = schema.safeParse(next);
    if (!parsed.success) throw new MigrationError(`${tableName} : ${parsed.error.issues.map((i) => i.message).join(" ; ")}`);
    return next;
  });
  await table.bulkPut(migrated);
}
