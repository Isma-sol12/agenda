/* Dépôt des notes. */
import type { Id } from "../../domain/schemas/common";
import type { Grade } from "../../domain/schemas/grade";
import type { DbContext } from "../context";
import { SyncedRepository } from "./base";

export class GradesRepository extends SyncedRepository<"grades"> {
  constructor(ctx: DbContext) {
    super(ctx, "grades");
  }

  /** Notes actives d'une matière dans une période (index composé). */
  listBySubjectAndPeriod(subjectId: Id, periodId: Id): Promise<Grade[]> {
    return this.whereEquals("[subjectId+periodId]", [subjectId, periodId]);
  }

  listByPeriod(periodId: Id): Promise<Grade[]> {
    return this.whereEquals("periodId", periodId);
  }
}
