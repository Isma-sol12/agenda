/* Dépôt des cours de l'horaire. */
import type { Id } from "../../domain/schemas/common";
import type { Course } from "../../domain/schemas/course";
import type { DbContext } from "../context";
import { SyncedRepository, compareText } from "./base";

export class CoursesRepository extends SyncedRepository<"courses"> {
  constructor(ctx: DbContext) {
    super(ctx, "courses");
  }

  /** Cours actifs d'une année, par jour puis par heure. */
  async listByYear(yearId: Id): Promise<Course[]> {
    return (await this.whereEquals("yearId", yearId)).sort((a, b) => a.weekday - b.weekday || compareText(a.start, b.start));
  }

  listBySubject(subjectId: Id): Promise<Course[]> {
    return this.whereEquals("subjectId", subjectId);
  }
}
