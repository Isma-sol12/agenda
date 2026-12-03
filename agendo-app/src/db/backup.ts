/* =========================================================
   Sauvegarde et restauration dans la base locale

   - exportBackup : lit tout dans UNE transaction en lecture seule.
     N'échoue jamais à cause des données : les incohérences et les
     éléments en quarantaine sont signalés, pas cachés.
   - replaceAllData (import, restauration d'une copie) : dans UNE seule
     transaction, (1) revalide le contenu, (2) copie les données
     actuelles dans « snapshots » (les 3 dernières copies sont gardées),
     (3) remplace tout. Si une étape échoue (fichier refusé, stockage
     plein, erreur), RIEN ne change : IndexedDB annule la transaction.
   - Jamais touchés : identifiant d'appareil, quarantaine, copies.
   ========================================================= */
import { checkBackupContent, countContent, latestStamp, type ContentCounts } from "../domain/backup";
import type { IntegrityIssue } from "../domain/relations";
import { newId } from "../domain/ids";
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, BackupContentSchema, DeletionLogEntrySchema, SYNCED_COLLECTIONS, type BackupContent, type BackupFile } from "../domain/schemas/backup";
import type { Settings } from "../domain/schemas/settings";
import type { Timestamp } from "../domain/schemas/common";
import { isLive } from "../domain/schemas/sync";
import { nextStamp, read, write, type DbContext } from "./context";
import { readSettings, readValid } from "./dataset-io";
import { RepositoryError } from "./errors";
import { pruneSnapshots, snapshotRestorable } from "./migrations";
import type { SnapshotEntry, SnapshotReason, StoredRecord } from "./schema";

export interface ExportResult {
  backup: BackupFile;
  /** Incohérences présentes dans les données exportées (le fichier reste complet). */
  integrityIssues: IntegrityIssue[];
  /** Éléments illisibles mis de côté : absents du fichier, récupérables par l'export brut. */
  quarantinedCount: number;
}

/** Toutes les données valides, supprimées comprises, avec les réglages et le journal. */
export function exportBackup(ctx: DbContext): Promise<ExportResult> {
  return read(ctx, async () => {
    const content = { deletionLog: [] } as unknown as BackupContent;
    for (const name of SYNCED_COLLECTIONS) (content[name] as unknown[]) = await readValid(ctx.db, name);
    const settings = await readSettings(ctx.db);
    if (settings !== undefined) content.settings = settings;
    content.deletionLog = (await ctx.db.deletionLog.toArray()).filter((e) => DeletionLogEntrySchema.safeParse(e).success);
    const quarantinedCount = await ctx.db.quarantine.count();
    // Les clés de la base sont uniques par table : pas de doublon bloquant possible ici
    return {
      backup: { format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, exportedAt: ctx.now().toISOString() as Timestamp, content },
      integrityIssues: checkBackupContent(content).integrityIssues,
      quarantinedCount,
    };
  });
}

export interface ReplaceOptions {
  /**
   * Accord EXPLICITE pour importer un contenu incohérent (références cassées…), donné APRÈS
   * l'avertissement de l'aperçu : on indique le nombre d'incohérences affiché à l'élève.
   * S'il ne correspond pas au contenu réellement importé, l'import est refusé.
   * Sans accord : refus (comportement par défaut). Les doublons restent toujours refusés.
   */
  allowIntegrityIssues?: { acknowledgedCount: number };
}

/** Restauration d'une copie de sécurité : état que l'app avait déjà, incohérences comprises. */
type InternalOptions = ReplaceOptions | { restoringSnapshot: true };

function consentError(count: number, options: InternalOptions): RepositoryError | undefined {
  if (count === 0 || "restoringSnapshot" in options) return undefined;
  const acknowledged = options.allowIntegrityIssues?.acknowledgedCount;
  if (acknowledged === count) return undefined;
  return acknowledged === undefined
    ? new RepositoryError("integrity", `Données incohérentes (${String(count)}) : rien n'a été modifié. Un accord explicite est nécessaire.`, { count })
    : new RepositoryError("integrity", `Accord donné pour ${String(acknowledged)} incohérence(s), le contenu en a ${String(count)} : rien n'a été modifié.`, {
        count,
        acknowledged,
      });
}

export interface ReplaceResult {
  /** Copie des données d'avant, restaurable par restoreSnapshot. */
  snapshotId: string;
  /** Incohérences acceptées (signalées, comme à l'ouverture). */
  integrityIssues: IntegrityIssue[];
}

/** Réglages après remplacement : ceux du contenu, sinon ceux de l'appareil ; toujours l'identifiant de CET appareil. */
function settingsAfter(content: BackupContent, current: Settings | undefined, ctx: DbContext): Settings | undefined {
  if (content.settings !== undefined) return { ...content.settings, deviceId: ctx.deviceId };
  if (current === undefined) return undefined;
  const yearExists = content.years.some((y) => y.id === current.currentYearId && isLive(y));
  if (current.currentYearId === undefined || yearExists) return current;
  // L'année affichée n'existe pas dans les données importées : simple préférence d'affichage, retirée
  const kept = { ...current };
  Reflect.deleteProperty(kept, "currentYearId");
  return kept;
}

/** Copie des données actuelles (tables de l'élève, réglages, journal). */
async function takeDataSnapshot(ctx: DbContext, reason: SnapshotReason, stamp: string): Promise<string> {
  const tables: Record<string, unknown[]> = {};
  for (const name of [...SYNCED_COLLECTIONS, "settings", "deletionLog"]) tables[name] = await ctx.db.table(name).toArray();
  const version = ctx.db.verno;
  const id = newId();
  await ctx.db.snapshots.add({ id, createdAt: stamp, reason, fromVersion: version, toVersion: version, tables });
  await pruneSnapshots(ctx.db.snapshots);
  return id;
}

/** Remplace TOUTES les données de l'élève, en une transaction, après une copie de sécurité. */
export function replaceAllData(ctx: DbContext, input: BackupContent, reason: SnapshotReason, options: InternalOptions = {}): Promise<ReplaceResult> {
  return write(ctx, async () => {
    // Défense en profondeur : même un contenu « déjà validé » est revalidé avant d'écrire
    const parsed = BackupContentSchema.safeParse(input);
    if (!parsed.success) throw new RepositoryError("validation", "Contenu de sauvegarde invalide : rien n'a été modifié.", parsed.error.issues);
    const content = parsed.data as BackupContent;
    const settings = settingsAfter(content, await readSettings(ctx.db), ctx);
    const final: BackupContent = { ...content, ...(settings === undefined ? {} : { settings }) };
    if (settings === undefined) Reflect.deleteProperty(final, "settings");
    const check = checkBackupContent(final);
    if (check.blocking.length > 0) throw new RepositoryError("integrity", "Identifiants en double : rien n'a été modifié.", check.blocking);
    const refused = consentError(check.integrityIssues.length, options);
    if (refused !== undefined) throw new RepositoryError(refused.code, refused.message, { ...(refused.details as object), issues: check.integrityIssues });
    const stamp = await nextStamp(ctx);
    const snapshotId = await takeDataSnapshot(ctx, reason, stamp);
    for (const name of SYNCED_COLLECTIONS) {
      await ctx.db.table(name).clear();
      await ctx.db.table(name).bulkAdd(final[name] as unknown as StoredRecord[]);
    }
    await ctx.db.deletionLog.clear();
    await ctx.db.deletionLog.bulkAdd(final.deletionLog);
    if (settings === undefined) await ctx.db.settings.delete("current");
    else await ctx.db.settings.put({ key: "current", value: settings });
    // Horloge monotone : les prochaines écritures restent postérieures aux données importées
    const latest = latestStamp(final);
    if (latest !== undefined && latest > stamp) await ctx.db.meta.put({ key: "clock", value: latest });
    return { snapshotId, integrityIssues: check.integrityIssues };
  });
}

export interface SnapshotSummary {
  id: string;
  createdAt: string;
  reason: SnapshotReason;
  fromVersion: number;
  toVersion: number;
  /** Copie d'une structure de base différente (migration qui transforme) : elle reste dans l'export brut. */
  restorable: boolean;
  counts: ContentCounts;
}

/** Copies de sécurité, la plus récente d'abord. */
export function listSnapshots(ctx: DbContext): Promise<SnapshotSummary[]> {
  return read(ctx, async () => {
    const all = await ctx.db.snapshots.orderBy("createdAt").reverse().toArray();
    return all.map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      reason: s.reason ?? "migration",
      fromVersion: s.fromVersion,
      toVersion: s.toVersion,
      restorable: snapshotRestorable(s.fromVersion, ctx.db.verno, ctx.db.migrations),
      counts: countContent(rawContent(s) as never),
    }));
  });
}

/** Contenu d'une copie, sous la forme d'une sauvegarde (non validé). */
function rawContent(snapshot: SnapshotEntry): Record<string, unknown> {
  const content: Record<string, unknown> = {};
  for (const name of SYNCED_COLLECTIONS) content[name] = snapshot.tables[name] ?? [];
  content["deletionLog"] = snapshot.tables["deletionLog"] ?? [];
  const settings = (snapshot.tables["settings"] as Array<{ value: unknown }> | undefined)?.[0]?.value;
  if (settings !== undefined) content["settings"] = settings;
  return content;
}

/**
 * Remet les données d'une copie (annuler un import, par exemple). Les données
 * actuelles sont elles-mêmes copiées avant. Les incohérences de la copie sont
 * acceptées : c'est un état que l'app avait déjà.
 */
export function restoreSnapshot(ctx: DbContext, id: string): Promise<ReplaceResult> {
  return write(ctx, async () => {
    const snapshot = await ctx.db.snapshots.get(id);
    if (snapshot === undefined) throw new RepositoryError("notFound", "Copie de sécurité introuvable", id);
    if (!snapshotRestorable(snapshot.fromVersion, ctx.db.verno, ctx.db.migrations)) {
      throw new RepositoryError("incompatible", "Copie d'une ancienne structure de la base : utiliser l'export brut.", { fromVersion: snapshot.fromVersion });
    }
    return replaceAllData(ctx, rawContent(snapshot) as unknown as BackupContent, "beforeRestore", { restoringSnapshot: true });
  });
}
