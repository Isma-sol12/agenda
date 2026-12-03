/* =========================================================
   Matières de la base, pour l'onglet Matières

   Lecture et ajout passent par le dépôt des matières (validation Zod,
   garde d'intégrité, transaction). La liste est relue automatiquement
   après chaque écriture validée (useLiveData) : ce qui est affiché est
   ce qui est réellement enregistré.
   ========================================================= */
import { useCallback } from "react";
import type { Subject } from "../../domain/schemas/subject";
import type { ReadyDatabase } from "../../db/open";
import { useLiveData } from "../../app/live";
import { saveErrorMessage, toSubjectDraft, visibleSubjects, type SubjectFormValues } from "./subjects";

export type AddResult = { ok: true; subject: Subject } | { ok: false; error: string };

export function useSubjects(db: Pick<ReadyDatabase, "repositories" | "subscribe">) {
  const { subjects } = db.repositories;
  const load = useCallback(async () => visibleSubjects(await subjects.list()), [subjects]);
  const { state, retry } = useLiveData(db, load);

  const add = useCallback(
    async (values: SubjectFormValues): Promise<AddResult> => {
      const checked = toSubjectDraft(values);
      if (!checked.ok) return checked;
      try {
        return { ok: true, subject: await subjects.create(checked.draft) };
      } catch (error) {
        return { ok: false, error: saveErrorMessage(error) };
      }
    },
    [subjects],
  );

  return { state, add, retry };
}
