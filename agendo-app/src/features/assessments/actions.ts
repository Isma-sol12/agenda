/* Écritures des épreuves, par le dépôt (Zod, intégrité, transaction, révision vérifiée) */
import type { ReadyDatabase } from "../../db/open";
import type { Assessment } from "../../domain/schemas/assessment";
import type { AssessmentInput } from "./assessment-form";

type AssessmentDb = Pick<ReadyDatabase, "repositories">;

/** Nouvelle épreuve (coefficient 1, en centièmes), ou modification de celle qui est donnée. */
export function saveAssessment(db: AssessmentDb, input: AssessmentInput, original?: Assessment): Promise<Assessment> {
  const { assessments } = db.repositories;
  if (original !== undefined) return assessments.update(original.id, input, { expectedRev: original.rev });
  const { title, ...rest } = input;
  return assessments.create({ ...rest, ...(title === undefined ? {} : { title }), kind: "test", weight: 100 as Assessment["weight"], revisionItems: [] });
}
