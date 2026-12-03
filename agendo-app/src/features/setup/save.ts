/* =========================================================
   Enregistrement de la configuration — étape 3.1

   completeSetup() (premier lancement) écrit TOUT en une transaction :
   année et périodes, matières choisies, année affichée, puis le profil
   (marqué « configuré » en dernier). Une erreur n'écrit rien : la
   configuration peut être reprise sans rien perdre.
   Les matières déjà présentes (même clé du catalogue) ne sont jamais
   recréées : rien n'est dupliqué, rien n'est remplacé.
   Les modifications ultérieures (Réglages) passent par les mêmes dépôts
   et ne suppriment jamais de matière, de cours, de devoir ni de note.
   ========================================================= */
import type { ReadyDatabase } from "../../db/open";
import type { Id, Timestamp } from "../../domain/schemas/common";
import type { Settings } from "../../domain/schemas/settings";
import type { StudentProfile } from "../../domain/schemas/student";
import type { YearPlan } from "../../db/repositories/years";
import type { SettingsInput } from "../../db/repositories/settings";
import { RepositoryError } from "../../db/errors";
import { SYNC_KEYS } from "../../db/repositories/base";
import { t } from "../../i18n";
import type { ProfileCatalog } from "../../profiles/catalog";
import { checkFirstName, checkSchool, checkYear, subjectDraftOf, type ProfileDraft, type SchoolValues, type SubjectChoice, type YearValues } from "./setup";

type SetupDb = Pick<ReadyDatabase, "transaction" | "repositories">;

export interface SetupDraft {
  firstName: string | undefined;
  school: Omit<ProfileDraft, "firstName" | "onboardingDoneAt">;
  year: YearPlan;
  subjects: SubjectChoice[];
}

/**
 * Réponses du premier lancement → brouillon à enregistrer. Chaque étape a déjà été contrôlée ;
 * une réponse devenue invalide entre-temps est refusée (« validation »), rien n'est écrit.
 */
export function buildSetupDraft(catalog: ProfileCatalog, answers: { firstName: string; school: SchoolValues; year: YearValues; subjects: SubjectChoice[] }): SetupDraft {
  const name = checkFirstName(answers.firstName);
  const school = checkSchool(catalog, answers.school);
  const year = checkYear(answers.year);
  if (!name.ok || !school.ok || !year.ok) throw new RepositoryError("validation", "Réponses du premier lancement invalides");
  return { firstName: name.firstName, school: school.fields, year: year.plan, subjects: answers.subjects };
}

/** Réglages par défaut d'un premier lancement (langue de référence, thème du système). */
export const DEFAULT_SETTINGS: SettingsInput = { language: "fr", theme: "auto" };

/** Réglages actuels sans les champs gérés par la base. */
export function settingsInputOf(settings: Settings | undefined): SettingsInput {
  if (settings === undefined) return DEFAULT_SETTINGS;
  const input: Partial<Settings> = { ...settings };
  delete input.deviceId;
  delete input.updatedAt;
  return input as SettingsInput;
}

export async function completeSetup(db: SetupDb, draft: SetupDraft, now: Timestamp): Promise<void> {
  const r = db.repositories;
  await db.transaction(async () => {
    const { year } = await r.years.savePlan(draft.year);
    const owned = new Set((await r.subjects.list()).map((s) => s.catalogKey).filter((k) => k !== undefined));
    for (const choice of draft.subjects) {
      if (choice.catalogKey !== undefined && owned.has(choice.catalogKey)) continue;
      await r.subjects.create(subjectDraftOf(choice));
    }
    await setCurrentYear(db, year.id);
    await r.profile.save({ ...draft.school, ...(draft.firstName === undefined ? {} : { firstName: draft.firstName }), onboardingDoneAt: now });
  });
}

/** Profil sans les champs gérés par la base. */
export function profileDraftOf(profile: StudentProfile): ProfileDraft {
  const draft: Partial<StudentProfile> = { ...profile };
  for (const key of SYNC_KEYS) Reflect.deleteProperty(draft, key);
  return draft as ProfileDraft;
}

/**
 * Modifie le prénom ou l'école SANS toucher au reste du profil (date de
 * configuration comprise). Refusé si le profil a changé entre-temps.
 */
export async function updateProfile(db: SetupDb, profile: StudentProfile, change: Partial<ProfileDraft> & { firstName?: string | undefined }): Promise<StudentProfile> {
  const draft: Record<string, unknown> = { ...profileDraftOf(profile), ...change };
  // L'école vient d'une liste OU d'un nom saisi : l'autre champ est effacé
  if ("schoolKey" in change && !("customSchoolName" in change)) delete draft.customSchoolName;
  if ("customSchoolName" in change && !("schoolKey" in change)) delete draft.schoolKey;
  return db.repositories.profile.save(draft as ProfileDraft, { expectedRev: profile.rev });
}

/** Année affichée (les autres réglages sont gardés tels quels). */
export async function setCurrentYear(db: SetupDb, yearId: Id): Promise<void> {
  const current = await db.repositories.settings.get();
  await db.repositories.settings.save({ ...settingsInputOf(current), currentYearId: yearId });
}

/** Message clair pour une configuration refusée ; dans tous les cas, rien n'a été enregistré. */
export function setupErrorMessage(error: unknown): string {
  if (error instanceof RepositoryError) {
    if (error.code === "storageFull") return t("setup.error.storageFull");
    if (error.code === "inUse") return t("setup.error.periodHasGrades");
    if (error.code === "validation" || error.code === "integrity") return t("setup.error.invalid");
    if (error.code === "conflict") return t("setup.error.conflict");
  }
  return t("setup.error.storage");
}
