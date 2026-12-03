/* =========================================================
   changesSince() : ce qui a changé depuis un instant donné

   C'est l'interface qu'un futur service de synchronisation utilisera.
   Aucun serveur n'est branché : la fonction est seulement préparée et
   testée. Elle renvoie :
   - les enregistrements créés, modifiés ou supprimés DOUCEMENT (ils
     portent deletedAt) depuis `since` ;
   - les enregistrements effacés DÉFINITIVEMENT depuis `since` (journal) ;
   - un curseur à repasser au prochain appel.
   Grâce à l'horloge monotone (context.ts), deux opérations n'ont jamais le
   même horodatage : le curseur ne fait ni manquer ni répéter de changement.
   Les réglages (propres à l'appareil) ne sont pas inclus.
   ========================================================= */
import type { Timestamp } from "../domain/schemas/common";
import type { SyncFields } from "../domain/schemas/sync";
import { read, type DbContext } from "./context";
import { parseStored } from "./dataset-io";
import { compareText } from "./repositories/base";
import { SYNCED_TABLE_NAMES, type SyncedTableName } from "./schema";

export interface RecordChange {
  collection: SyncedTableName;
  record: SyncFields & Record<string, unknown>;
}

export interface PurgedRecord {
  collection: SyncedTableName;
  id: string;
  at: Timestamp;
}

export interface ChangeSet {
  changes: RecordChange[];
  purged: PurgedRecord[];
  /** À passer comme `since` au prochain appel (undefined : base vide). */
  cursor: Timestamp | undefined;
}

/** Changements strictement postérieurs à `since` (tout, si `since` est absent). */
export function changesSince(ctx: DbContext, since?: Timestamp): Promise<ChangeSet> {
  return read(ctx, async () => {
    const changes: RecordChange[] = [];
    for (const collection of SYNCED_TABLE_NAMES) {
      const table = ctx.db.table(collection);
      const rows = since === undefined ? await table.toArray() : await table.where("updatedAt").above(since).toArray();
      for (const row of rows) {
        const record = parseStored<RecordChange["record"]>(collection, row);
        // Un enregistrement illisible n'est jamais transmis (il part en quarantaine au démarrage)
        if (record !== undefined) changes.push({ collection, record });
      }
    }
    const log = since === undefined ? await ctx.db.deletionLog.toArray() : await ctx.db.deletionLog.where("at").above(since).toArray();
    const purged = log
      .filter((e) => e.kind === "purge")
      .map((e) => ({ collection: e.collection, id: e.recordId, at: e.at as Timestamp }))
      .sort((a, b) => compareText(a.at, b.at) || compareText(a.id, b.id));
    const order = (c: SyncedTableName) => SYNCED_TABLE_NAMES.indexOf(c);
    changes.sort(
      (a, b) =>
        compareText(a.record.updatedAt, b.record.updatedAt) || order(a.collection) - order(b.collection) || compareText(a.record.id, b.record.id),
    );
    const stamps = [...changes.map((c) => c.record.updatedAt), ...purged.map((p) => p.at), ...(since === undefined ? [] : [since])];
    const cursor = stamps.reduce<Timestamp | undefined>((max, t) => (max === undefined || t > max ? t : max), undefined);
    return { changes, purged, cursor };
  });
}
