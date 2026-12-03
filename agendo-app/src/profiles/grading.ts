/* =========================================================
   Règles officielles de calcul des notes, et règles effectives

   - OfficialGradingRules : lues depuis profiles/data/grading/*.json,
     validées, puis GELÉES (lecture seule). Jamais stockées dans la base,
     jamais modifiables depuis les réglages. Chaque règle porte un statut
     « verified » ou « toConfirm » avec sa justification.
   - Préférences de l'élève (affichage) et règles personnelles (uniquement
     sans profil officiel) : dans les réglages, séparées (domain/schemas).
   ========================================================= */
import { z } from "zod";
import { CentiSchema, KeySchema, textSchema } from "../domain/schemas/common";
import { GradingRulesSchema, type GradingRules } from "../domain/schemas/grading";
import { MAX_PERIODS_PER_YEAR } from "../domain/schemas/academic";
import type { Settings } from "../domain/schemas/settings";

/** Toutes les règles qui doivent porter un statut. Une règle sans statut est refusée. */
export const RULE_KEYS = [
  "scale.min",
  "scale.max",
  "scale.step",
  "scale.passing",
  "rounding.period.step",
  "rounding.period.mode",
  "rounding.annual.step",
  "rounding.annual.mode",
  "rounding.general.step",
  "rounding.general.mode",
  "aggregation.annualFrom",
  "aggregation.generalFrom",
  "aggregation.subjectWeighting",
  "aggregation.emptyPeriod",
  "aggregation.emptySubject",
  "periodComputation",
  "generalAverage.excludedCatalogKeys",
  "periodTemplate",
] as const;
export type RuleKey = (typeof RULE_KEYS)[number];

export const RuleStatusSchema = z.strictObject({
  status: z.enum(["verified", "toConfirm"]),
  /** Source ou raison du statut ; pour « toConfirm », ce qui reste à vérifier. */
  note: textSchema(300),
});
export type RuleStatus = z.infer<typeof RuleStatusSchema>;

const statusShape = Object.fromEntries(RULE_KEYS.map((k) => [k, RuleStatusSchema])) as Record<RuleKey, typeof RuleStatusSchema>;

export const OfficialGradingFileSchema = z.strictObject({
  cantonKey: KeySchema,
  source: textSchema(300),
  rules: GradingRulesSchema,
  /** Disciplines du catalogue exclues de la moyenne générale. */
  generalAverage: z.strictObject({ excludedCatalogKeys: z.array(KeySchema) }),
  /** Modèle de périodes proposé à la création d'une année (modifiable par l'élève). */
  periodTemplate: z
    .strictObject({
      count: z.number().int().min(1).max(MAX_PERIODS_PER_YEAR),
      weights: z.array(CentiSchema.refine((w) => w > 0, "poids strictement positif")),
    })
    .refine((t) => t.weights.length === t.count, "un poids par période"),
  status: z.strictObject(statusShape),
});
export type OfficialGradingFile = z.infer<typeof OfficialGradingFileSchema>;

/** Règles officielles, en lecture seule (gelées en profondeur au chargement). */
export type OfficialGradingRules = DeepReadonly<OfficialGradingFile> & { readonly toConfirm: readonly RuleKey[] };

type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

/** Gèle un objet et tout ce qu'il contient : toute modification lève une erreur en mode strict. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** Valide un fichier de règles officielles et le rend non modifiable. */
export function toOfficialGradingRules(raw: unknown): OfficialGradingRules {
  const file = OfficialGradingFileSchema.parse(raw);
  const toConfirm = RULE_KEYS.filter((k) => file.status[k].status === "toConfirm");
  return deepFreeze({ ...file, toConfirm });
}

/** Règles réellement utilisées par le moteur pour un élève. */
export type EffectiveGradingRules =
  /** Profil officiel : ses règles s'appliquent toujours, rien ne peut les remplacer. */
  | { source: "official"; rules: GradingRules; official: OfficialGradingRules }
  /** Pas de profil officiel (« Autre ») : règles personnelles de l'élève, étiquetées comme telles. */
  | { source: "custom"; rules: GradingRules }
  /** Pas de profil officiel ni de règles personnelles : aucune moyenne ne peut être calculée. */
  | { source: "none" };

/**
 * Choisit les règles du moteur. Avec un profil officiel, les règles
 * personnelles éventuellement présentes dans les réglages sont IGNORÉES.
 */
export function resolveEffectiveRules(
  official: OfficialGradingRules | undefined,
  settings: Pick<Settings, "customGradingRules"> | undefined,
): EffectiveGradingRules {
  if (official !== undefined) return { source: "official", rules: official.rules as GradingRules, official };
  const custom = settings?.customGradingRules;
  return custom === undefined ? { source: "none" } : { source: "custom", rules: custom };
}
