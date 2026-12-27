/* Dépôt des évaluations. */
import type { Assessment } from "../../domain/schemas/assessment";
import type { Id } from "../../domain/schemas/common";
import type { DbContext } from "../context";
import { SyncedRepository } from "./base";

export class AssessmentsRepository extends SyncedRepository<"assessments"> {
  constructor(ctx: DbContext) {
    super(ctx, "assessments");
  }

  listBySubject(subjectId: Id): Promise<Assessment[]> {
    return this.whereEquals("subjectId", subjectId);
  }
}
