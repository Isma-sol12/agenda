/* =========================================================
   Données de l'onglet Horaire, lues en direct (étape 3.3)

   Tout le jeu de données (lu en UNE transaction, validé), l'année
   affichée, les matières et enseignants proposés, et la source des
   plages horaires. Relu après chaque écriture validée (useLiveData).
   ========================================================= */
import { useCallback, useMemo } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { Dataset } from "../../domain/dataset";
import type { AcademicYear } from "../../domain/schemas/academic";
import type { Subject, Teacher } from "../../domain/schemas/subject";
import { useLiveData } from "../../app/live";
import { loadCatalog } from "../../profiles/catalog";
import { live } from "../../services/queries/common";
import { compareText } from "../../utils/compare";
import { visibleSubjects } from "../subjects/subjects";
import { slotKeyOf, slotSource, type SlotSource } from "./slots";

export interface ScheduleData {
  data: Dataset;
  /** Année affichée (réglages, sinon la plus récente) : les nouveaux cours y sont ajoutés. */
  year: AcademicYear | undefined;
  /** Matières proposées (non archivées). */
  subjects: Subject[];
  /** Enseignants proposés (non archivés). */
  teachers: Teacher[];
  /** Tous les enseignants actifs, archivés compris (noms affichés dans l'horaire). */
  allTeachers: Teacher[];
  slots: SlotSource;
  slotKey: string;
}

export function scheduleDataOf(data: Dataset, catalog = loadCatalog()): ScheduleData {
  const years = live(data, "years").sort((a, b) => compareText(a.start, b.start));
  const year = years.find((y) => y.id === data.settings?.currentYearId) ?? years.at(-1);
  return {
    data,
    year,
    subjects: visibleSubjects(data.subjects),
    teachers: live(data, "teachers").filter((x) => x.archivedAt === undefined),
    allTeachers: live(data, "teachers"),
    slots: slotSource(data.lessonSlotSets, data.profile, catalog),
    slotKey: slotKeyOf(data.profile),
  };
}

export function useSchedule(db: Pick<ReadyDatabase, "readDataset" | "subscribe">) {
  const catalog = useMemo(() => loadCatalog(), []);
  const load = useCallback(async () => scheduleDataOf(await db.readDataset(), catalog), [db, catalog]);
  return useLiveData(db, load);
}
