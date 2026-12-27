/* Dépôt des exceptions de cours (cours annulé ou déplacé un jour donné). */
import type { Id } from "../../domain/schemas/common";
import type { CourseException } from "../../domain/schemas/course";
import type { DbContext } from "../context";
import { SyncedRepository, compareText } from "./base";

export class CourseExceptionsRepository extends SyncedRepository<"courseExceptions"> {
  constructor(ctx: DbContext) {
    super(ctx, "courseExceptions");
  }

  /** Exceptions actives d'un cours, dans l'ordre des dates. */
  async listByCourse(courseId: Id): Promise<CourseException[]> {
    return (await this.whereEquals("courseId", courseId)).sort((a, b) => compareText(a.date, b.date));
  }
}
