/* =========================================================
   Dépôt des réglages de CET appareil (un seul enregistrement)

   Les réglages ne sont pas synchronisés : ils décrivent l'appareil
   (langue, thème, identifiant). deviceId et updatedAt sont remplis ici.
   ========================================================= */
import { SettingsSchema, type Settings } from "../../domain/schemas/settings";
import { nextStamp, write, type DbContext } from "../context";
import { guardIntegrity, loadDataset, readSettings } from "../dataset-io";
import { RepositoryError } from "../errors";
import { stripUndefined } from "./base";

export type SettingsInput = Omit<Settings, "deviceId" | "updatedAt">;

export class SettingsRepository {
  constructor(private readonly ctx: DbContext) {}

  /** Réglages, ou undefined (premier lancement, ou réglages illisibles mis en quarantaine). */
  get(): Promise<Settings | undefined> {
    return readSettings(this.ctx.db);
  }

  /** Enregistre les réglages (remplacement complet, validé). */
  save(input: SettingsInput): Promise<Settings> {
    return write(this.ctx, async () => {
      const before = await loadDataset(this.ctx.db);
      const parsed = SettingsSchema.safeParse(stripUndefined({ ...input, deviceId: this.ctx.deviceId, updatedAt: await nextStamp(this.ctx) }));
      if (!parsed.success) throw new RepositoryError("validation", "Réglages invalides", parsed.error.issues);
      // Par exemple : l'année affichée doit exister et être active
      guardIntegrity(before, { ...before, settings: parsed.data });
      await this.ctx.db.settings.put({ key: "current", value: parsed.data });
      return parsed.data;
    });
  }
}
