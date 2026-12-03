/* =========================================================
   Catalogue des profils : chargement, cohérence, résolution

   Les fichiers sont trouvés automatiquement (import.meta.glob) : ajouter
   un établissement, un type d'école ou un canton revient à ajouter un
   fichier JSON, sans toucher au code ni au moteur de moyennes.
   buildCatalog est une fonction pure : elle valide chaque fichier et
   vérifie la cohérence de l'ensemble, sans rien corriger ni deviner.
   ========================================================= */
import {
  RawCantonSchema,
  RawSchoolSchema,
  RawSchoolTypeSchema,
  toCantonProfile,
  toSchoolProfile,
  toSchoolTypeProfile,
  decimalToCenti,
  type CantonProfile,
  type LessonSlotTemplate,
  type SchoolProfile,
  type SchoolTypeProfile,
} from "./schemas";
import { CONFIGURABLE_RULE_KEYS, OfficialGradingFileSchema, toOfficialGradingRules, type OfficialGradingRules, type RuleKey, type RuleStatus } from "./grading";
import { findOverlaps, timeRangesOverlap } from "../domain/times";

/** Fichiers bruts, indexés par chemin. */
export interface ProfileFiles {
  cantons: Record<string, unknown>;
  schoolTypes: Record<string, unknown>;
  schools: Record<string, unknown>;
  grading: Record<string, unknown>;
}

export interface ProfileCatalog {
  cantons: ReadonlyMap<string, CantonProfile>;
  schoolTypes: ReadonlyMap<string, SchoolTypeProfile>;
  schools: ReadonlyMap<string, SchoolProfile>;
  grading: ReadonlyMap<string, OfficialGradingRules>;
}

export type CatalogIssueCode =
  | "invalidFile" // le fichier ne respecte pas son schéma
  | "fileNameMismatch" // le nom du fichier n'est pas son identifiant
  | "duplicateKey" // deux fichiers ont le même identifiant
  | "missingGrading" // type d'école d'un canton sans fichier de règles
  | "orphanGrading" // règles d'un type d'école inconnu ou sans canton
  | "gradingMismatch" // règle différente de la valeur validée du fichier canton
  | "verifiedWithoutSource" // règle « vérifiée » sans texte officiel cité
  | "notImposedConflict" // règle de calcul « non imposée », ou valeur imposée malgré « non imposée »
  | "exampleVerified" // canton d'exemple avec une règle « vérifiée »
  | "unknownCanton" // canton référencé inexistant
  | "unknownSchoolType" // type d'école référencé inexistant
  | "unknownCatalogKey" // discipline exclue inconnue de ce type d'école
  | "duplicateSubject" // même matière deux fois dans un type d'école
  | "yearOutOfRange" // degré au-delà du nombre d'années du type
  | "invalidSlot" // période dont la fin ne suit pas le début
  | "unsortedSlots" // périodes pas dans l'ordre de la journée
  | "overlappingSlots" // périodes superposées
  | "slotNames" // noms de périodes en double, ou pas H1…Hn sans trou
  | "invalidBreak" // pause incohérente ou superposée à une période
  | "inconsistentCompleteness" // « complet » contredit par les données
  | "verifiedIncomplete"; // horaires « vérifiés » mais incomplets

export interface CatalogIssue {
  code: CatalogIssueCode;
  file: string;
  detail?: string;
}

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.json$/, "");

/** Valide un groupe de fichiers et les indexe par identifiant. */
function loadGroup<R extends { id: string }, T>(
  files: Record<string, unknown>,
  schema: { safeParse: (v: unknown) => { success: true; data: R } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } } },
  convert: (raw: R) => T,
  issues: CatalogIssue[],
): Map<string, T> {
  const out = new Map<string, T>();
  for (const [path, content] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const parsed = schema.safeParse(content);
    if (!parsed.success) {
      issues.push({ code: "invalidFile", file: path, detail: parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(" ; ") });
      continue;
    }
    if (baseName(path) !== parsed.data.id) issues.push({ code: "fileNameMismatch", file: path, detail: parsed.data.id });
    if (out.has(parsed.data.id)) {
      issues.push({ code: "duplicateKey", file: path, detail: parsed.data.id });
      continue;
    }
    out.set(parsed.data.id, convert(parsed.data));
  }
  return out;
}

/** Vérifie que les règles officielles ne contredisent pas le fichier canton validé. */
function checkGradingAgainstCanton(file: string, g: OfficialGradingRules, canton: CantonProfile, issues: CatalogIssue[]) {
  const c = canton.grading;
  const r = g.rules;
  // Règle → valeur attendue d'après le fichier canton (undefined : absente du fichier)
  const fromCanton: Partial<Record<RuleKey, [unknown, unknown]>> = {
    "scale.min": [r.scale.min, c.min],
    "scale.max": [r.scale.max, c.max],
    "scale.step": [r.scale.step, c.step],
    "scale.passing": [r.scale.passing, c.passing],
    "rounding.period.step": [r.rounding.period.step, c.periodRounding],
    "rounding.general.step": [r.rounding.general.step, c.generalRounding],
    "aggregation.generalFrom": [r.aggregation.generalFrom, c.generalFrom],
  };
  if (c.annualRounding !== undefined) fromCanton["rounding.annual.step"] = [r.rounding.annual.step, c.annualRounding];
  for (const [key, pair] of Object.entries(fromCanton) as Array<[RuleKey, [unknown, unknown]]>) {
    if (pair[0] !== pair[1]) issues.push({ code: "gradingMismatch", file, detail: key });
  }
  // Un modèle de périodes imposé doit correspondre à la suggestion du fichier canton.
  // Poids du fichier (1, 1) convertis exactement en centièmes (100, 100).
  const suggested = canton.suggestedPeriods;
  if (g.periodTemplate !== undefined) {
    if (g.periodTemplate.count !== suggested.count) issues.push({ code: "gradingMismatch", file, detail: "periodTemplate" });
    else if (suggested.weights !== undefined && suggested.weights.map(decimalToCenti).join() !== g.periodTemplate.weights.join()) {
      issues.push({ code: "gradingMismatch", file, detail: "periodTemplate.weights" });
    }
  }
  const configurable: readonly RuleKey[] = CONFIGURABLE_RULE_KEYS;
  for (const [key, status] of Object.entries(g.status) as Array<[RuleKey, RuleStatus]>) {
    if (status.status === "verified") {
      if (canton.isExample) issues.push({ code: "exampleVerified", file, detail: key });
      else if (status.legalSource === undefined) issues.push({ code: "verifiedWithoutSource", file, detail: key });
    }
    if (status.status === "notImposed" && !configurable.includes(key)) issues.push({ code: "notImposedConflict", file, detail: key });
  }
  // « Non imposé » : le fichier ne doit rien imposer pour cette règle
  if (g.status.periodTemplate.status === "notImposed" && g.periodTemplate !== undefined) {
    issues.push({ code: "notImposedConflict", file, detail: "periodTemplate" });
  }
  if (g.status["generalAverage.excludedCatalogKeys"].status === "notImposed" && g.generalAverage.excludedCatalogKeys.length > 0) {
    issues.push({ code: "notImposedConflict", file, detail: "generalAverage.excludedCatalogKeys" });
  }
}

function checkSchool(file: string, s: SchoolProfile, issues: CatalogIssue[]) {
  const add = (code: CatalogIssueCode, detail?: string) => issues.push({ code, file, ...(detail === undefined ? {} : { detail }) });
  s.slots.forEach((slot) => {
    if (slot.start >= slot.end) add("invalidSlot", slot.name);
  });
  // Chaque période commence après la précédente (slice(1) : la période i suit s.slots[i])
  if (s.slots.slice(1).some((slot, i) => (s.slots[i] as LessonSlotTemplate).start >= slot.start)) add("unsortedSlots");
  if (findOverlaps(s.slots).length > 0) add("overlappingSlots");
  // Noms : H1…Hn sans doublon ; périodes connues + manquantes = suite complète
  const names = [...s.slots.map((x) => x.name), ...s.missingSlots];
  const numbers = names.map((n) => (/^H([1-9]\d*)$/.exec(n)?.[1] ?? "x")).map(Number);
  const unique = new Set(numbers);
  if (unique.size !== names.length || numbers.some((n) => Number.isNaN(n)) || (names.length > 0 && Math.max(...numbers) !== names.length)) {
    add("slotNames");
  }
  for (const b of s.breaks) {
    if (b.start >= b.end || s.slots.some((slot) => timeRangesOverlap(slot, b))) add("invalidBreak", `${b.start}-${b.end}`);
  }
  const looksComplete = s.slots.length > 0 && s.missingSlots.length === 0 && !s.laterSlotsMissing;
  if (s.complete !== looksComplete) add("inconsistentCompleteness");
  if (s.verified && !s.complete) add("verifiedIncomplete");
}

/** Construit le catalogue et la liste de TOUS les problèmes de cohérence trouvés. */
export function buildCatalog(files: ProfileFiles): { catalog: ProfileCatalog; issues: CatalogIssue[] } {
  const issues: CatalogIssue[] = [];
  const cantons = loadGroup(files.cantons, RawCantonSchema, toCantonProfile, issues);
  const schoolTypes = loadGroup(files.schoolTypes, RawSchoolTypeSchema, toSchoolTypeProfile, issues);
  const schools = loadGroup(files.schools, RawSchoolSchema, toSchoolProfile, issues);

  /* --- Types d'école : canton connu, matières uniques, degrés possibles --- */
  for (const t of schoolTypes.values()) {
    if (t.cantonKey !== undefined && !cantons.has(t.cantonKey)) issues.push({ code: "unknownCanton", file: t.key, detail: t.cantonKey });
    const keys = [...t.subjects, ...t.options].map((s) => s.key);
    for (const k of keys.filter((k, i) => keys.indexOf(k) !== i)) issues.push({ code: "duplicateSubject", file: t.key, detail: k });
    const yearCount = t.yearCount;
    for (const s of [...t.subjects, ...t.options]) {
      if (yearCount !== undefined && s.years.some((y) => y > yearCount)) issues.push({ code: "yearOutOfRange", file: t.key, detail: s.key });
    }
  }

  /* --- Règles officielles : une par type d'école, cohérentes avec le fichier canton --- */
  const grading = new Map<string, OfficialGradingRules>();
  for (const [path, content] of Object.entries(files.grading).sort(([a], [b]) => a.localeCompare(b))) {
    const parsed = OfficialGradingFileSchema.safeParse(content);
    if (!parsed.success) {
      issues.push({ code: "invalidFile", file: path, detail: parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(" ; ") });
      continue;
    }
    const rules = toOfficialGradingRules(content);
    if (baseName(path) !== rules.schoolTypeKey) issues.push({ code: "fileNameMismatch", file: path, detail: rules.schoolTypeKey });
    const type = schoolTypes.get(rules.schoolTypeKey);
    const canton = type?.cantonKey === undefined ? undefined : cantons.get(type.cantonKey);
    // Type inconnu, ou sans canton (« Autre » : règles personnelles seulement)
    if (type === undefined || canton === undefined) {
      issues.push({ code: "orphanGrading", file: path, detail: rules.schoolTypeKey });
      continue;
    }
    checkGradingAgainstCanton(path, rules, canton, issues);
    // Disciplines exclues : doivent exister dans CE type d'école
    const known = new Set([...type.subjects, ...type.options].map((x) => x.key));
    for (const k of rules.generalAverage.excludedCatalogKeys) if (!known.has(k)) issues.push({ code: "unknownCatalogKey", file: path, detail: k });
    grading.set(rules.schoolTypeKey, rules);
  }
  for (const t of schoolTypes.values()) {
    if (t.cantonKey !== undefined && cantons.has(t.cantonKey) && !grading.has(t.key)) issues.push({ code: "missingGrading", file: t.key });
  }

  /* --- Établissements : canton et types connus, horaires cohérents --- */
  for (const s of schools.values()) {
    if (!cantons.has(s.cantonKey)) issues.push({ code: "unknownCanton", file: s.key, detail: s.cantonKey });
    for (const type of s.typeKeys) {
      if (!schoolTypes.has(schoolTypeKey(s.cantonKey, type))) issues.push({ code: "unknownSchoolType", file: s.key, detail: type });
    }
    checkSchool(s.key, s, issues);
  }

  return { catalog: { cantons, schoolTypes, schools, grading }, issues };
}

/** Clé du profil de type d'école d'un canton : « geneve » + « college » → « geneve-college ». */
export function schoolTypeKey(cantonKey: string, typeKey: string): string {
  return `${cantonKey}-${typeKey}`;
}

/* ---------- Fichiers de l'application ---------- */

/** Fichiers embarqués dans l'application (trouvés automatiquement). */
export const PROFILE_FILES: ProfileFiles = {
  cantons: import.meta.glob("./data/cantons/*.json", { eager: true, import: "default" }),
  schoolTypes: import.meta.glob("./data/school-types/*.json", { eager: true, import: "default" }),
  schools: import.meta.glob("./data/schools/*.json", { eager: true, import: "default" }),
  grading: import.meta.glob("./data/grading/*.json", { eager: true, import: "default" }),
};

/**
 * Catalogue de l'application. Les tests garantissent qu'il n'a aucun
 * problème ; si un fichier invalide était quand même publié, l'erreur
 * est levée au lieu d'utiliser des données douteuses.
 */
export function loadCatalog(files: ProfileFiles = PROFILE_FILES): ProfileCatalog {
  const { catalog, issues } = buildCatalog(files);
  if (issues.length > 0) throw new Error(`Profils incohérents : ${issues.map((i) => `${i.code} (${i.file})`).join(", ")}`);
  return catalog;
}

/* ---------- Résolution canton → type → établissement ---------- */

export interface ProfileSelection {
  cantonKey: string;
  schoolTypeKey: string;
  schoolKey?: string | undefined;
}

export type ResolvedProfile =
  | {
      ok: true;
      /** Absent pour « Autre » (pas de canton dans le catalogue). */
      canton?: CantonProfile;
      schoolType: SchoolTypeProfile;
      school?: SchoolProfile;
      /** Règles officielles du TYPE d'école ; absentes sans canton (règles personnelles). */
      officialRules?: OfficialGradingRules;
    }
  | { ok: false; reason: "unknownCanton" | "unknownSchoolType" | "unknownSchool" | "schoolTypeNotInCanton" | "schoolNotInCanton" | "typeNotOfferedBySchool" };

/** Résout le choix de l'élève et vérifie que canton, type et établissement vont ensemble. */
export function resolveProfile(catalog: ProfileCatalog, selection: ProfileSelection): ResolvedProfile {
  const schoolType = catalog.schoolTypes.get(selection.schoolTypeKey);
  if (schoolType === undefined) return { ok: false, reason: "unknownSchoolType" };
  const canton = catalog.cantons.get(selection.cantonKey);
  // Un canton absent du catalogue n'est permis qu'avec un type d'école sans canton (« Autre »)
  if (canton === undefined && schoolType.cantonKey !== undefined) return { ok: false, reason: "unknownCanton" };
  if (canton !== undefined && schoolType.cantonKey !== canton.key) return { ok: false, reason: "schoolTypeNotInCanton" };

  let school: SchoolProfile | undefined;
  if (selection.schoolKey !== undefined) {
    const found = catalog.schools.get(selection.schoolKey);
    if (found === undefined) return { ok: false, reason: "unknownSchool" };
    if (canton === undefined || found.cantonKey !== canton.key) return { ok: false, reason: "schoolNotInCanton" };
    school = found;
    if (!found.typeKeys.some((t) => schoolTypeKey(found.cantonKey, t) === schoolType.key)) {
      return { ok: false, reason: "typeNotOfferedBySchool" };
    }
  }
  const officialRules = canton === undefined ? undefined : catalog.grading.get(schoolType.key);
  return {
    ok: true,
    schoolType,
    ...(canton === undefined ? {} : { canton }),
    ...(school === undefined ? {} : { school }),
    ...(officialRules === undefined ? {} : { officialRules }),
  };
}
