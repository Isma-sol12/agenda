/* Dépôt des objectifs de moyenne. */
import type { Id } from "../../domain/schemas/common";
import type { Goal } from "../../domain/schemas/grade";
import type { DbContext } from "../context";
import { SyncedRepository } from "./base";

export class GoalsRepository extends SyncedRepository<"goals"> {
  constructor(ctx: DbContext) {
    super(ctx, "goals");
  }

  listByYear(yearId: Id): Promise<Goal[]> {
    return this.whereEquals("yearId", yearId);
  }
}
