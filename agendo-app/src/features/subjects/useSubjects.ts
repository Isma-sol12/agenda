/* =========================================================
   Matières de la base, pour l'onglet Matières

   Lecture et ajout passent par le dépôt des matières (validation Zod,
   garde d'intégrité, transaction). Après un ajout, la liste est relue
   depuis la base : ce qui est affiché est ce qui est réellement enregistré.
   ========================================================= */
import { useCallback, useEffect, useState } from "react";
import type { Subject } from "../../domain/schemas/subject";
import type { Repositories } from "../../db/repositories";
import { saveErrorMessage, toSubjectDraft, visibleSubjects, type SubjectFormValues } from "./subjects";

export type SubjectsState = { status: "loading" } | { status: "error" } | { status: "ready"; subjects: Subject[] };

export type AddResult = { ok: true; subject: Subject } | { ok: false; error: string };

export function useSubjects(repositories: Pick<Repositories, "subjects">) {
  const [state, setState] = useState<SubjectsState>({ status: "loading" });

  const reload = useCallback(async () => {
    try {
      const subjects = await repositories.subjects.list();
      setState({ status: "ready", subjects: visibleSubjects(subjects) });
    } catch {
      setState({ status: "error" });
    }
  }, [repositories]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useCallback(
    async (values: SubjectFormValues): Promise<AddResult> => {
      const checked = toSubjectDraft(values);
      if (!checked.ok) return checked;
      try {
        const subject = await repositories.subjects.create(checked.draft);
        await reload();
        return { ok: true, subject };
      } catch (error) {
        return { ok: false, error: saveErrorMessage(error) };
      }
    },
    [repositories, reload],
  );

  const retry = useCallback(() => {
    setState({ status: "loading" });
    void reload();
  }, [reload]);

  return { state, add, retry };
}
