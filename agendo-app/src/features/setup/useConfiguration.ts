/* =========================================================
   Configuration actuelle, lue en direct (étape 3.1)

   Profil, réglages, année affichée (et ses périodes), matières visibles.
   Relue après chaque écriture validée (useLiveData) : le premier
   lancement et les Réglages affichent toujours ce qui est enregistré.
   L'année affichée est celle des réglages ; à défaut, la plus récente.
   ========================================================= */
import { useCallback } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { AcademicPeriod, AcademicYear } from "../../domain/schemas/academic";
import type { StudentProfile } from "../../domain/schemas/student";
import type { Settings } from "../../domain/schemas/settings";
import type { Subject } from "../../domain/schemas/subject";
import { useLiveData } from "../../app/live";
import { visibleSubjects } from "../subjects/subjects";

export interface Configuration {
  profile: StudentProfile | undefined;
  settings: Settings | undefined;
  year: AcademicYear | undefined;
  periods: AcademicPeriod[];
  subjects: Subject[];
}

type ConfigDb = Pick<ReadyDatabase, "repositories" | "subscribe">;

export async function loadConfiguration(db: Pick<ReadyDatabase, "repositories">): Promise<Configuration> {
  const r = db.repositories;
  const [profile, settings, years, subjects] = await Promise.all([r.profile.get(), r.settings.get(), r.years.listChronological(), r.subjects.list()]);
  const year = years.find((y) => y.id === settings?.currentYearId) ?? years.at(-1);
  const periods = year === undefined ? [] : await r.periods.listByYear(year.id);
  return { profile, settings, year, periods, subjects: visibleSubjects(subjects) };
}

/** Vrai quand le premier lancement est terminé (profil marqué « configuré »). */
export function isConfigured(config: Configuration): boolean {
  return config.profile?.onboardingDoneAt !== undefined;
}

export function useConfiguration(db: ConfigDb) {
  const load = useCallback(() => loadConfiguration(db), [db]);
  return useLiveData(db, load);
}
