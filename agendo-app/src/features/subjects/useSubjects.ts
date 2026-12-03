/* =========================================================
   Matières de la base, pour l'onglet Matières

   Lecture et ajout passent par le dépôt des matières (validation Zod,
   garde d'intégrité, transaction). La liste est relue automatiquement
   après chaque écriture validée (useLiveData) : ce qui est affiché est
   ce qui est réellement enregistré.
   ========================================================= */
import { useCallback } from "react";
import type { Subject, Teacher } from "../../domain/schemas/subject";
import type { ReadyDatabase } from "../../db/open";
import { useLiveData } from "../../app/live";
import { saveErrorMessage, subjectName, toSubjectDraft, visibleSubjects, type SubjectFormValues } from "./subjects";

export interface SubjectsData {
  visible: Subject[];
  /** Archivées (étape 3.3) : cachées des listes, réactivables. */
  archived: Subject[];
  /** Enseignants actifs (noms de la feuille de modification). */
  teachers: Teacher[];
}

const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

export async function loadSubjects(db: Pick<ReadyDatabase, "repositories">): Promise<SubjectsData> {
  const [subjects, teachers] = await Promise.all([db.repositories.subjects.list(), db.repositories.teachers.list()]);
  const archived = subjects.filter((s) => s.archivedAt !== undefined).sort((a, b) => collator.compare(subjectName(a), subjectName(b)));
  return { visible: visibleSubjects(subjects), archived, teachers };
}

export type AddResult = { ok: true; subject: Subject } | { ok: false; error: string };

export function useSubjects(db: Pick<ReadyDatabase, "repositories" | "subscribe">) {
  const { subjects } = db.repositories;
  const load = useCallback(() => loadSubjects(db), [db]);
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
