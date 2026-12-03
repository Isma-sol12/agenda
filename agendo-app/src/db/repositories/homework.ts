/* Dépôt des devoirs. */
import type { Id } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import type { DbContext } from "../context";
import { SyncedRepository } from "./base";

export class HomeworkRepository extends SyncedRepository<"homework"> {
  constructor(ctx: DbContext) {
    super(ctx, "homework");
  }

  listBySubject(subjectId: Id): Promise<Homework[]> {
    return this.whereEquals("subjectId", subjectId);
  }
}
