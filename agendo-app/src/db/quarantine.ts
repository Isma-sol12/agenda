/* =========================================================
   Quarantaine des données illisibles

   Au démarrage, chaque enregistrement est revalidé. Un enregistrement
   invalide (modifié à la main, abîmé, écrit par un bug) ne fait pas
   planter l'app et n'est PAS effacé : il est déplacé, tel quel, dans la
   table « quarantine », avec la raison. Il reste exportable.
   ========================================================= */
import { newId } from "../domain/ids";
import { SettingsSchema } from "../domain/schemas/settings";
import { nextStamp, write, type DbContext } from "./context";
import { SYNCED_TABLE_NAMES, TABLE_SCHEMAS, type QuarantineEntry } from "./schema";
import type { z } from "zod";

const MAX_REASON = 500;

function reasonOf(error: z.ZodError): string {
  return error.issues
    .map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`)
    .join(" ; ")
    .slice(0, MAX_REASON);
}

/** Déplace les enregistrements invalides en quarantaine. Renvoie ce qui a été mis de côté. */
export function quarantineInvalidRecords(ctx: DbContext): Promise<QuarantineEntry[]> {
  return write(ctx, async () => {
    const entries: QuarantineEntry[] = [];
    let stamp: string | undefined;
    const setAside = async (table: string, key: string, raw: unknown, error: z.ZodError) => {
      stamp ??= await nextStamp(ctx);
      const entry: QuarantineEntry = { id: newId(), table, raw, reason: reasonOf(error), at: stamp };
      await ctx.db.quarantine.add(entry);
      await ctx.db.table(table).delete(key);
      entries.push(entry);
    };
    for (const table of SYNCED_TABLE_NAMES) {
      for (const row of await ctx.db.table<{ id: string }>(table).toArray()) {
        const parsed = TABLE_SCHEMAS[table].safeParse(row);
        if (!parsed.success) await setAside(table, row.id, row, parsed.error);
      }
    }
    const settings = await ctx.db.settings.get("current");
    if (settings !== undefined) {
      const parsed = SettingsSchema.safeParse(settings.value);
      if (!parsed.success) await setAside("settings", "current", settings, parsed.error);
    }
    return entries;
  });
}
