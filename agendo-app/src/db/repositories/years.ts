/* Dépôt des années scolaires (plusieurs années gardées pour l'historique). */
import type { AcademicYear } from "../../domain/schemas/academic";
import type { DbContext } from "../context";
import { SyncedRepository, compareText } from "./base";

export class YearsRepository extends SyncedRepository<"years"> {
  constructor(ctx: DbContext) {
    super(ctx, "years");
  }

  /** Années actives, de la plus ancienne à la plus récente. */
  async listChronological(): Promise<AcademicYear[]> {
    return (await this.list()).sort((a, b) => compareText(a.start, b.start));
  }
}
