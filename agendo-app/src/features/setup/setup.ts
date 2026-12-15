/* =========================================================
   Logique de la configuration (sans React) — étape 3.1

   Sert au premier lancement ET aux Réglages (tout reste modifiable).
   Principes :
   - rien n'est supposé : canton, type d'école, établissement, degré,
     dates de l'année et périodes sont choisis par l'élève ;
   - aucune règle non vérifiée n'est présentée comme officielle : le
     résumé des règles reprend le statut de chaque règle du profil ;
   - les dates proposées (découpage égal des périodes) sont une aide de
     saisie, affichée comme telle, jamais une date officielle ;
   - les matières du profil sont des SUGGESTIONS (fichiers « exemple »).
   ========================================================= */
import type { ProfileCatalog, ResolvedProfile } from "../../profiles/catalog";
import type { CatalogSubject, SchoolProfile, SchoolTypeProfile } from "../../profiles/schemas";
import { resolveProfile, schoolTypeKey } from "../../profiles/catalog";
import type { StudentProfile } from "../../domain/schemas/student";
import type { Subject } from "../../domain/schemas/subject";
import type { Color, Icon, LocalDate } from "../../domain/schemas/common";
import { fromDayNumber, toDayNumber, tryLocalDate } from "../../domain/dates";
import type { Draft } from "../../db/repositories/base";
import type { PeriodPlan, YearPlan } from "../../db/repositories/years";
import { t } from "../../i18n";
import { compareNames } from "../../i18n/collate";

/** Canton hors catalogue (autre pays, ou type d'école non listé) : pas de règles officielles. */
export const OTHER_CANTON = "other";
export const OTHER_SCHOOL_TYPE = "autre";
export const MAX_FIRST_NAME = 30;
export const MAX_SCHOOL_NAME = 60;
export const MAX_YEAR_LABEL = 20;
/** Nombres de périodes proposés (aucun n'est imposé ni présélectionné). */
export const PERIOD_COUNT_CHOICES = [1, 2, 3, 4, 5, 6] as const;

/* ---------- École ---------- */

export interface SchoolValues {
  cantonKey: string;
  schoolTypeKey: string;
  /** Absent : « pas dans la liste » (customSchoolName) ou pas encore choisi. */
  schoolKey?: string | undefined;
  customSchoolName: string;
  gradeLevel?: number | undefined;
}

export interface Choice {
  key: string;
  label: string;
}

export function cantonChoices(catalog: ProfileCatalog): Choice[] {
  const cantons = [...catalog.cantons.values()].map((c) => ({ key: c.key, label: c.name }));
  return [...cantons, { key: OTHER_CANTON, label: t("setup.school.otherCanton") }];
}

export function schoolTypeChoices(catalog: ProfileCatalog, cantonKey: string): SchoolTypeProfile[] {
  const types = [...catalog.schoolTypes.values()];
  if (cantonKey === OTHER_CANTON) return types.filter((s) => s.cantonKey === undefined);
  return types.filter((s) => s.cantonKey === cantonKey);
}

/** Établissements du canton qui proposent ce type d'école, par nom. */
export function schoolChoices(catalog: ProfileCatalog, cantonKey: string, typeKey: string): SchoolProfile[] {
  return [...catalog.schools.values()]
    .filter((s) => s.cantonKey === cantonKey && s.typeKeys.some((k) => schoolTypeKey(s.cantonKey, k) === typeKey))
    .sort((a, b) => compareNames(a.name, b.name));
}

/** Degrés proposés : ceux du type d'école, sinon 1 à 8 (aucune durée d'études supposée au-delà). */
export function gradeLevelChoices(type: SchoolTypeProfile | undefined): number[] {
  const count = type?.yearCount ?? 8;
  return Array.from({ length: count }, (_, i) => i + 1);
}

export type SchoolErrors = Partial<Record<"cantonKey" | "schoolTypeKey" | "school" | "gradeLevel", string>>;

export type ProfileDraft = Draft<StudentProfile>;

/** Contrôle de la partie « école » ; le profil n'est écrit que si tout va ensemble. */
export function checkSchool(catalog: ProfileCatalog, values: SchoolValues): { ok: true; fields: Omit<ProfileDraft, "firstName" | "onboardingDoneAt"> } | { ok: false; errors: SchoolErrors } {
  const errors: SchoolErrors = {};
  if (values.cantonKey === "") errors.cantonKey = t("setup.error.cantonRequired");
  if (values.schoolTypeKey === "") errors.schoolTypeKey = t("setup.error.typeRequired");
  const customName = values.customSchoolName.trim().replace(/\s+/g, " ");
  if (values.schoolKey === undefined) {
    if (customName === "") errors.school = t("setup.error.schoolRequired");
    else if ([...customName].length > MAX_SCHOOL_NAME) errors.school = t("setup.error.tooLong", { max: MAX_SCHOOL_NAME });
  }
  if (values.gradeLevel === undefined) errors.gradeLevel = t("setup.error.gradeRequired");
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const resolved = resolveProfile(catalog, { cantonKey: values.cantonKey, schoolTypeKey: values.schoolTypeKey, schoolKey: values.schoolKey });
  // Combinaison impossible (ex. établissement d'un autre canton gardé après un changement)
  if (!resolved.ok) return { ok: false, errors: { school: t("setup.error.mismatch") } };
  return {
    ok: true,
    fields: {
      cantonKey: values.cantonKey,
      schoolTypeKey: values.schoolTypeKey,
      ...(values.schoolKey === undefined ? { customSchoolName: customName } : { schoolKey: values.schoolKey }),
      gradeLevel: values.gradeLevel as number,
    } as Omit<ProfileDraft, "firstName" | "onboardingDoneAt">,
  };
}

/** Valeurs du formulaire à partir d'un profil enregistré. */
export function schoolValuesOf(profile: StudentProfile): SchoolValues {
  return {
    cantonKey: profile.cantonKey,
    schoolTypeKey: profile.schoolTypeKey,
    schoolKey: profile.schoolKey,
    customSchoolName: profile.customSchoolName ?? "",
    gradeLevel: profile.gradeLevel,
  };
}

/** Prénom facultatif : espaces retirés ; trop long refusé. */
export function checkFirstName(value: string): { ok: true; firstName: string | undefined } | { ok: false; error: string } {
  const name = value.trim().replace(/\s+/g, " ");
  if ([...name].length > MAX_FIRST_NAME) return { ok: false, error: t("setup.error.tooLong", { max: MAX_FIRST_NAME }) };
  return { ok: true, firstName: name === "" ? undefined : name };
}

/* ---------- Ce qu'Agendo sait des règles (affichage honnête) ---------- */

export interface RulesSummary {
  /** Sans profil officiel (« Autre ») : l'élève choisira ses règles. */
  official: boolean;
  /** Profil d'exemple (pas le règlement d'un canton réel). */
  example: boolean;
  verified: number;
  toConfirm: number;
  notImposed: number;
  /** Horaires des cours de l'établissement vérifiés. */
  scheduleVerified: boolean | undefined;
}

export function rulesSummary(resolved: Extract<ResolvedProfile, { ok: true }>): RulesSummary {
  const rules = resolved.officialRules;
  const total = rules === undefined ? 0 : Object.keys(rules.status).length;
  const toConfirm = rules?.toConfirm.length ?? 0;
  const notImposed = rules?.notImposed.length ?? 0;
  return {
    official: rules !== undefined,
    // « exemple » d'un type d'école ne concerne que ses listes de matières : seul le canton compte ici
    example: resolved.canton?.isExample === true,
    verified: total - toConfirm - notImposed,
    toConfirm,
    notImposed,
    scheduleVerified: resolved.school?.verified,
  };
}

/** Phrases du résumé, dans l'ordre d'affichage. */
export function rulesSummaryLines(summary: RulesSummary): string[] {
  const lines: string[] = [];
  if (!summary.official) lines.push(t("setup.rules.none"));
  else if (summary.verified === 0) lines.push(t("setup.rules.noneVerified", { toConfirm: summary.toConfirm }));
  else lines.push(t("setup.rules.partial", { verified: summary.verified, toConfirm: summary.toConfirm, notImposed: summary.notImposed }));
  if (summary.example) lines.push(t("setup.rules.example"));
  if (summary.scheduleVerified === true) lines.push(t("setup.rules.scheduleVerified"));
  if (summary.scheduleVerified === false) lines.push(t("setup.rules.scheduleToComplete"));
  return lines;
}

/* ---------- Année scolaire et périodes ---------- */

export interface PeriodValues {
  id?: PeriodPlan["id"];
  label?: string | undefined;
  weight?: number | undefined;
  start: string;
  end: string;
}

export interface YearValues {
  id?: YearPlan["id"];
  label: string;
  start: string;
  end: string;
  periods: PeriodValues[];
}

/** Libellé proposé (« 2026-2027 ») : un simple nom, modifiable, pas une date officielle. */
export function suggestYearLabel(today: LocalDate): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const first = month >= 7 ? year : year - 1;
  return `${String(first)}-${String(first + 1)}`;
}

/**
 * Découpage égal de l'année en `count` périodes consécutives (aide de saisie).
 * Sans dates d'année valides : périodes vides, à remplir.
 */
export function splitPeriods(start: string, end: string, count: number): Array<{ start: string; end: string }> {
  const from = tryLocalDate(start);
  const to = tryLocalDate(end);
  if (from === undefined || to === undefined || from >= to) return Array.from({ length: count }, () => ({ start: "", end: "" }));
  const first = toDayNumber(from);
  const days = toDayNumber(to) - first + 1;
  return Array.from({ length: count }, (_, i) => ({
    start: fromDayNumber(first + Math.floor((days * i) / count)),
    end: fromDayNumber(first + Math.floor((days * (i + 1)) / count) - 1),
  }));
}

/**
 * Change le nombre de périodes : les premières gardent leur identifiant (donc
 * leurs notes) ; les dates sont redécoupées également, à ajuster par l'élève.
 */
export function resizePeriods(values: YearValues, count: number): PeriodValues[] {
  return splitPeriods(values.start, values.end, count).map((dates, i) => {
    const kept = values.periods[i];
    return { ...(kept === undefined ? {} : { id: kept.id, label: kept.label, weight: kept.weight }), ...dates };
  });
}

export type YearErrors = Partial<Record<"label" | "start" | "end" | "periods", string>> & { periodFields?: Record<number, string> };

/** Contrôle complet ; renvoie le plan prêt pour YearsRepository.savePlan. */
export function checkYear(values: YearValues): { ok: true; plan: YearPlan } | { ok: false; errors: YearErrors } {
  const errors: YearErrors = {};
  const label = values.label.trim().replace(/\s+/g, " ");
  if (label === "") errors.label = t("setup.error.yearLabelRequired");
  else if ([...label].length > MAX_YEAR_LABEL) errors.label = t("setup.error.tooLong", { max: MAX_YEAR_LABEL });
  const start = tryLocalDate(values.start);
  const end = tryLocalDate(values.end);
  // Champ vide : date manquante ; texte incomplet ou impossible (31.02…) : format rappelé
  const dateError = (text: string) => (text.trim() === "" ? t("setup.error.dateRequired") : t("setup.error.dateFormat"));
  if (start === undefined) errors.start = dateError(values.start);
  if (end === undefined) errors.end = dateError(values.end);
  else if (start !== undefined && end <= start) errors.end = t("setup.error.endBeforeStart");

  if (values.periods.length === 0) errors.periods = t("setup.error.periodCountRequired");
  const periodFields: Record<number, string> = {};
  const periods: PeriodPlan[] = [];
  let previousEnd: LocalDate | undefined;
  values.periods.forEach((p, i) => {
    const ps = tryLocalDate(p.start);
    const pe = tryLocalDate(p.end);
    if (ps === undefined || pe === undefined) periodFields[i] = t("setup.error.periodDates");
    else if (pe < ps) periodFields[i] = t("setup.error.endBeforeStart");
    else if (start !== undefined && end !== undefined && (ps < start || pe > end)) periodFields[i] = t("setup.error.periodOutsideYear");
    else if (previousEnd !== undefined && ps <= previousEnd) periodFields[i] = t("setup.error.periodOverlap");
    if (ps !== undefined && pe !== undefined) {
      previousEnd = pe;
      periods.push({ ...(p.id === undefined ? {} : { id: p.id }), ...(p.label === undefined ? {} : { label: p.label }), ...(p.weight === undefined ? {} : { weight: p.weight }), start: ps, end: pe });
    }
  });
  if (Object.keys(periodFields).length > 0) errors.periodFields = periodFields;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, plan: { ...(values.id === undefined ? {} : { id: values.id }), label, start: start as LocalDate, end: end as LocalDate, periods } };
}

/** Valeurs du formulaire à partir d'une année enregistrée et de ses périodes. */
export function yearValuesOf(year: { id: YearPlan["id"]; label: string; start: string; end: string }, periods: ReadonlyArray<{ id: PeriodPlan["id"]; label?: string | undefined; weight: number; start: string; end: string }>): YearValues {
  return {
    id: year.id,
    label: year.label,
    start: year.start,
    end: year.end,
    periods: periods.map((p) => ({ id: p.id, label: p.label, weight: p.weight, start: p.start, end: p.end })),
  };
}

/* ---------- Matières du catalogue ---------- */

export interface CatalogPick {
  key: string;
  /** Matière principale du type d'école pour ce degré (sinon : option). */
  main: boolean;
  /** Déjà dans les matières de l'élève (jamais ajoutée deux fois). */
  alreadyAdded: boolean;
  color: Color;
  icon: Icon;
}

/** Matières proposées par le type d'école pour un degré : principales d'abord, puis options. */
export function catalogPicks(type: SchoolTypeProfile | undefined, gradeLevel: number | undefined, existing: readonly Pick<Subject, "catalogKey">[]): CatalogPick[] {
  if (type === undefined) return [];
  const owned = new Set(existing.map((s) => s.catalogKey).filter((k) => k !== undefined));
  const forGrade = (s: CatalogSubject) => gradeLevel === undefined || s.years.includes(gradeLevel);
  const toPick = (s: CatalogSubject, main: boolean): CatalogPick => ({ key: s.key, main, alreadyAdded: owned.has(s.key), color: s.color as Color, icon: s.icon as Icon });
  const main = type.subjects.filter(forGrade).map((s) => toPick(s, true));
  const keys = new Set(main.map((p) => p.key));
  const options = type.options.filter((s) => forGrade(s) && !keys.has(s.key)).map((s) => toPick(s, false));
  return [...main, ...options];
}

/** Matière choisie dans la configuration (du catalogue, éventuellement personnalisée, ou créée). */
export interface SubjectChoice {
  /** Clé du catalogue ; absente pour une matière créée par l'élève. */
  catalogKey?: string | undefined;
  /** Nom personnalisé (obligatoire sans catalogKey). */
  customName?: string | undefined;
  color: Color;
  icon: Icon;
}

export function subjectDraftOf(choice: SubjectChoice): Draft<Subject> {
  return {
    ...(choice.catalogKey === undefined ? {} : { catalogKey: choice.catalogKey }),
    ...(choice.customName === undefined ? {} : { customName: choice.customName }),
    color: choice.color,
    icon: choice.icon,
    countsInGeneralAverage: true,
  } as Draft<Subject>;
}
