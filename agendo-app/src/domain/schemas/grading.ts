/* =========================================================
   Règles de calcul des notes (GradingRules)

   Ce schéma décrit TOUTES les règles dont le moteur a besoin. Le moteur
   ne contient aucune valeur par défaut et ne connaît aucun canton :
   les règles viennent d'un profil officiel (lecture seule, étape 2.4)
   ou des réglages personnels d'un élève sans profil officiel.

   Chaque arrondi est un réglage explicite, à chaque niveau, avec son pas
   ET son sens. Rien n'est supposé : un règlement qui ne précise pas un
   point doit être marqué « à confirmer » dans le profil, pas deviné ici.
   ========================================================= */
import { z } from "zod";
import { CentiSchema } from "./common";

/** Borne technique : nombre maximal de notes possibles sur l'échelle (protège la recherche de la note visée). */
export const MAX_ALLOWED_GRADES = 1000;

/**
 * Sens de l'arrondi (valeurs toujours positives) :
 * - halfUp : la moitié monte (4,25 → 4,3) ;
 * - halfDown : la moitié descend (4,25 → 4,2) ;
 * - halfEven : la moitié va vers le chiffre pair (4,25 → 4,2 ; 4,35 → 4,4) ;
 * - down : toujours vers le bas (troncature) ;
 * - up : toujours vers le haut.
 */
export const RoundingModeSchema = z.enum(["halfUp", "halfDown", "halfEven", "down", "up"]);
export type RoundingMode = z.infer<typeof RoundingModeSchema>;

/** Arrondi d'un niveau : pas en centièmes (10 = dixième, 50 = demi-point) ou « none » (valeur exacte gardée). */
export const RoundingRuleSchema = z.strictObject({
  step: z.union([z.literal("none"), CentiSchema.refine((s) => s > 0, "pas strictement positif")]),
  mode: RoundingModeSchema,
});
export type RoundingRule = z.infer<typeof RoundingRuleSchema>;

export const GradingRulesSchema = z
  .strictObject({
    /** Échelle des notes saisies : min, max, pas entre deux notes, seuil de suffisance. */
    scale: z.strictObject({
      min: CentiSchema,
      max: CentiSchema,
      step: CentiSchema.refine((s) => s > 0, "pas strictement positif"),
      passing: CentiSchema,
    }),
    /** Arrondi officiel à chaque niveau. */
    rounding: z.strictObject({
      /** Note d'une matière sur une période (à partir des notes). */
      period: RoundingRuleSchema,
      /** Note annuelle d'une matière (à partir des notes de période). */
      annual: RoundingRuleSchema,
      /** Moyenne générale (de la période ou de l'année, à partir des notes des matières). */
      general: RoundingRuleSchema,
    }),
    aggregation: z.strictObject({
      /** La note annuelle se calcule à partir des notes de période arrondies, ou exactes. */
      annualFrom: z.enum(["rounded", "exact"]),
      /** La moyenne générale se calcule à partir des notes des matières arrondies, ou exactes. */
      generalFrom: z.enum(["rounded", "exact"]),
      /** Les matières comptent pareil dans la moyenne générale, ou selon leur poids. */
      subjectWeighting: z.enum(["equal", "weighted"]),
      /** Période sans note : ignorée dans la note annuelle, ou note annuelle impossible à établir. */
      emptyPeriod: z.enum(["skip", "noResult"]),
      /** Matière sans note : ignorée dans la moyenne générale, ou moyenne générale impossible à établir. */
      emptySubject: z.enum(["skip", "noResult"]),
    }),
  })
  .superRefine((r, ctx) => {
    const { min, max, step, passing } = r.scale;
    if (min >= max) ctx.addIssue({ code: "custom", path: ["scale", "max"], message: "max doit dépasser min" });
    else if ((max - min) % step !== 0) ctx.addIssue({ code: "custom", path: ["scale", "step"], message: "le pas doit diviser l'écart max − min" });
    else if ((max - min) / step + 1 > MAX_ALLOWED_GRADES) {
      ctx.addIssue({ code: "custom", path: ["scale", "step"], message: "trop de notes possibles" });
    }
    if (passing < min || passing > max) ctx.addIssue({ code: "custom", path: ["scale", "passing"], message: "seuil hors de l'échelle" });
  });
export type GradingRules = z.infer<typeof GradingRulesSchema>;
