/* =========================================================
   Nettoyage définitif des éléments supprimés

   Une suppression est d'abord douce (restaurable). Le nettoyage
   définitif n'est possible qu'après un délai minimal, et chaque
   effacement est inscrit au journal (pour la synchronisation future).
   Il est refusé s'il cassait une référence encore active.
   ========================================================= */
import type { CollectionName } from "../domain/dataset";
import { newId } from "../domain/ids";
import type { Timestamp } from "../domain/schemas/common";
import { isLive, type SyncFields } from "../domain/schemas/sync";
import { nextStamp, write, type DbContext } from "./context";
import { guardIntegrity, loadDataset, parseStored } from "./dataset-io";
import { RepositoryError } from "./errors";
import { SYNCED_TABLE_NAMES, type DeletionLogEntry } from "./schema";
import type { PurgedRecord } from "./changes";

/** Délai minimal entre une suppression et son effacement définitif. */
export const MIN_RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;

/** Efface définitivement ce qui a été supprimé avant `olderThan`. */
export function purgeDeleted(ctx: DbContext, olderThan: Timestamp): Promise<PurgedRecord[]> {
  return write(ctx, async () => {
    if (Date.parse(olderThan) > ctx.now().getTime() - MIN_RETENTION_DAYS * DAY_MS) {
      throw new RepositoryError("retention", `Effacement définitif possible seulement après ${String(MIN_RETENTION_DAYS)} jours`, olderThan);
    }
    const before = await loadDataset(ctx.db);
    const stamp = await nextStamp(ctx);
    const batchId = newId();
    const log: DeletionLogEntry[] = [];
    let after = before;
    for (const collection of SYNCED_TABLE_NAMES) {
      const rows = await ctx.db.table(collection).toArray();
      const old = rows
        .map((row) => parseStored<SyncFields>(collection, row))
        .filter((r): r is SyncFields => r !== undefined && !isLive(r) && (r.deletedAt as string) < olderThan);
      if (old.length === 0) continue;
      const ids = new Set(old.map((r) => r.id as string));
      if (collection !== "profile") {
        after = { ...after, [collection]: (after[collection as CollectionName] as SyncFields[]).filter((r) => !ids.has(r.id)) };
      }
      await ctx.db.table(collection).bulkDelete([...ids]);
      for (const id of ids) log.push({ id: newId(), batchId, kind: "purge", collection, recordId: id, rootId: id, at: stamp });
    }
    guardIntegrity(before, after);
    await ctx.db.deletionLog.bulkAdd(log);
    return log.map((e) => ({ collection: e.collection, id: e.recordId, at: stamp }));
  });
}
