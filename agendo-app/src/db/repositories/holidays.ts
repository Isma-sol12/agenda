/* Dépôt des vacances. */
import type { Holiday } from "../../domain/schemas/academic";
import type { DbContext } from "../context";
import { SyncedRepository, compareText } from "./base";

export class HolidaysRepository extends SyncedRepository<"holidays"> {
  constructor(ctx: DbContext) {
    super(ctx, "holidays");
  }

  /** Vacances actives, dans l'ordre des dates. */
  async listChronological(): Promise<Holiday[]> {
    return (await this.list()).sort((a, b) => compareText(a.start, b.start));
  }
}
