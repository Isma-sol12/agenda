/* Dépôt des périodes d'une année (nombre libre, aucun nombre supposé). */
import type { AcademicPeriod } from "../../domain/schemas/academic";
import type { Id } from "../../domain/schemas/common";
import type { DbContext } from "../context";
import { SyncedRepository } from "./base";

export class PeriodsRepository extends SyncedRepository<"periods"> {
  constructor(ctx: DbContext) {
    super(ctx, "periods");
  }

  /** Périodes actives d'une année, dans l'ordre de leurs numéros. */
  async listByYear(yearId: Id): Promise<AcademicPeriod[]> {
    return (await this.whereEquals("yearId", yearId)).sort((a, b) => a.order - b.order);
  }
}
