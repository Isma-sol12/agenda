/* =========================================================
   Dépôt du profil de l'élève (un seul profil actif)

   Le profil porte les champs de synchronisation comme les autres
   entités. save() crée le profil la première fois, puis le met à jour.
   ========================================================= */
import { newId } from "../../domain/ids";
import type { StudentProfile } from "../../domain/schemas/student";
import { isLive } from "../../domain/schemas/sync";
import { nextStamp, write, type DbContext } from "../context";
import { readValid } from "../dataset-io";
import { RepositoryError } from "../errors";
import type { StoredRecord } from "../schema";
import { assertNoSyncKeys, canonical, revise, stripUndefined, validateRecord, type Draft, type WriteOptions } from "./base";

export class ProfileRepository {
  constructor(private readonly ctx: DbContext) {}

  /** Profil actif, ou undefined avant l'accueil. */
  async get(): Promise<StudentProfile | undefined> {
    return (await readValid(this.ctx.db, "profile")).find(isLive);
  }

  /** Crée ou remplace le profil (champs absents = effacés). */
  save(draft: Draft<StudentProfile>, options: WriteOptions = {}): Promise<StudentProfile> {
    return write(this.ctx, async () => {
      assertNoSyncKeys(draft);
      const current = await this.get();
      if (options.expectedRev !== undefined && current?.rev !== options.expectedRev) {
        throw new RepositoryError("conflict", "Profil modifié entre-temps", { expected: options.expectedRev, actual: current?.rev });
      }
      if (current !== undefined) {
        const { id, createdAt, rev, updatedAt, updatedBy } = current;
        const merged = stripUndefined({ ...draft, id, createdAt, rev, updatedAt, updatedBy });
        if (canonical(merged) === canonical(current)) return current;
        const record = validateRecord<StudentProfile>("profile", revise(this.ctx, merged, await nextStamp(this.ctx)));
        await this.ctx.db.profile.put(record as unknown as StoredRecord);
        return record;
      }
      const stamp = await nextStamp(this.ctx);
      const record = validateRecord<StudentProfile>(
        "profile",
        stripUndefined({ ...draft, id: newId(), createdAt: stamp, updatedAt: stamp, rev: 1, updatedBy: this.ctx.deviceId }),
      );
      await this.ctx.db.profile.add(record as unknown as StoredRecord);
      return record;
    });
  }
}
