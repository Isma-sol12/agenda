/* Dépôt des grilles de périodes (H1, H2…) d'un établissement ou personnelles. */
import type { Key } from "../../domain/schemas/common";
import type { LessonSlotSet } from "../../domain/schemas/student";
import type { DbContext } from "../context";
import { SyncedRepository } from "./base";

export class LessonSlotSetsRepository extends SyncedRepository<"lessonSlotSets"> {
  constructor(ctx: DbContext) {
    super(ctx, "lessonSlotSets");
  }

  listBySchool(schoolKey: Key): Promise<LessonSlotSet[]> {
    return this.whereEquals("schoolKey", schoolKey);
  }
}
