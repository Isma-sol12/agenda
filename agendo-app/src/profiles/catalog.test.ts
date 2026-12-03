/* Tests des profils réels de l'application : validation des 23 fichiers, copie fidèle, cohérence */
import { describe, expect, it } from "vitest";
import { PROFILE_FILES, buildCatalog, loadCatalog, resolveProfile } from "./catalog";
import { RULE_KEYS } from "./grading";
import { RawCantonSchema, RawSchoolSchema, RawSchoolTypeSchema } from "./schemas";

/** Contenu brut (texte) des copies de l'application et des fichiers d'origine validés. */
const appCopies = import.meta.glob("./data/{cantons,school-types,schools}/*.json", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const originals = import.meta.glob("../../../agendo/profils/**/*.json", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const name = (path: string) => path.slice(path.lastIndexOf("/") + 1);

describe("les fichiers de profils", () => {
  it("23 fichiers d'origine : 2 cantons, 5 types d'école, 16 établissements", () => {
    expect(Object.keys(originals)).toHaveLength(23);
    expect(Object.keys(PROFILE_FILES.cantons)).toHaveLength(2);
    expect(Object.keys(PROFILE_FILES.schoolTypes)).toHaveLength(5);
    expect(Object.keys(PROFILE_FILES.schools)).toHaveLength(16);
    expect(Object.keys(appCopies)).toHaveLength(23);
  });
  it.each(Object.keys(originals).map((p) => [name(p), p]))("%s : copie identique, octet pour octet, au fichier validé", (file, path) => {
    const copy = Object.entries(appCopies).find(([p]) => name(p) === file);
    expect(copy?.[1]).toBe(originals[path]);
  });
  it.each(Object.entries(PROFILE_FILES.cantons))("canton %s : schéma strict respecté", (_, content) => {
    expect(RawCantonSchema.safeParse(content).success).toBe(true);
  });
  it.each(Object.entries(PROFILE_FILES.schoolTypes))("type d'école %s : schéma strict respecté", (_, content) => {
    expect(RawSchoolTypeSchema.safeParse(content).success).toBe(true);
  });
  it.each(Object.entries(PROFILE_FILES.schools))("établissement %s : schéma strict respecté", (_, content) => {
    expect(RawSchoolSchema.safeParse(content).success).toBe(true);
  });
});

describe("le catalogue de l'application", () => {
  const { catalog, issues } = buildCatalog(PROFILE_FILES);
  it("aucun problème de cohérence dans l'ensemble des fichiers", () => expect(issues).toEqual([]));
  it("loadCatalog charge le même catalogue", () => expect([...loadCatalog().schools.keys()]).toEqual([...catalog.schools.keys()]));
  it("seul André-Chavanne a des horaires vérifiés", () => {
    expect([...catalog.schools.values()].filter((s) => s.verified).map((s) => s.key)).toEqual(["andre-chavanne"]);
  });
  it("tous les établissements sont à Genève et leurs types existent", () => {
    for (const s of catalog.schools.values()) {
      expect(s.cantonKey).toBe("geneve");
      for (const t of s.typeKeys) expect(catalog.schoolTypes.has(`geneve-${t}`)).toBe(true);
    }
  });
  it("les listes de matières des types d'école sont des EXEMPLES, jamais présentées comme officielles", () => {
    for (const key of ["geneve-college", "geneve-ecg", "geneve-commerce", "suisse-generique"]) {
      expect(catalog.schoolTypes.get(key)?.isExample).toBe(true);
    }
    // « Autre » n'impose aucune matière : tout est en option
    expect(catalog.schoolTypes.get("autre")).toMatchObject({ isExample: false, subjects: [] });
  });
  it("le canton « suisse » est un exemple : aucune de ses règles n'est vérifiée", () => {
    expect(catalog.cantons.get("suisse")?.isExample).toBe(true);
    expect(catalog.grading.get("suisse-generique")?.toConfirm).toEqual(RULE_KEYS);
  });
});

describe("Collège de Genève : règles vérifiées (RGymCG, REST), à confirmer et non imposées", () => {
  const college = loadCatalog().grading.get("geneve-college");
  const SOURCE = "RGymCG C 1 10.71, art. 4 et 22 à 26 ; REST C 1 10.31, art. 27";
  it("règles vérifiées, chacune avec le texte officiel cité", () => {
    const verified = RULE_KEYS.filter((k) => college?.status[k].status === "verified");
    expect(verified).toEqual([
      "scale.min",
      "scale.max",
      "scale.step",
      "scale.passing",
      "rounding.period.step",
      "rounding.annual.step",
      "rounding.general.step",
      "aggregation.annualFrom",
      "aggregation.generalFrom",
      "aggregation.subjectWeighting",
    ]);
    for (const key of verified.filter((k) => k !== "aggregation.subjectWeighting")) expect(college?.status[key].legalSource).toBe(SOURCE);
  });
  it("disciplines à poids égal dans la moyenne générale (RGymCG, art. 22)", () => {
    expect(college?.rules.aggregation.subjectWeighting).toBe("equal");
    expect(college?.status["aggregation.subjectWeighting"]).toMatchObject({ status: "verified", legalSource: "RGymCG C 1 10.71, art. 22" });
  });
  it("à confirmer : sens de l'arrondi à mi-chemin, périodes et matières sans note", () => {
    expect(college?.toConfirm).toEqual([
      "rounding.period.mode",
      "rounding.annual.mode",
      "rounding.general.mode",
      "aggregation.emptyPeriod",
      "aggregation.emptySubject",
    ]);
    for (const key of college?.toConfirm ?? []) {
      expect(college?.status[key].note.length).toBeGreaterThan(10);
      expect(college?.status[key].legalSource).toBeUndefined();
    }
  });
  it("non imposé : nombre de périodes, coefficients des évaluations, disciplines exclues", () => {
    expect(college?.notImposed).toEqual(["periodComputation", "generalAverage.excludedCatalogKeys", "periodTemplate"]);
    expect(college?.periodTemplate).toBeUndefined(); // deux semestres ne sont pas imposés
    expect(college?.generalAverage.excludedCatalogKeys).toEqual([]); // ni éducation physique ni options exclues
  });
  it("valeurs : 1 à 6 au demi-point, 4,0 suffisant, dixièmes, annuelle et générale depuis les notes établies au dixième", () => {
    expect(college?.rules.scale).toEqual({ min: 100, max: 600, step: 50, passing: 400 });
    expect([college?.rules.rounding.period.step, college?.rules.rounding.annual.step, college?.rules.rounding.general.step]).toEqual([10, 10, 10]);
    expect(college?.rules.aggregation.annualFrom).toBe("rounded");
    expect(college?.rules.aggregation.generalFrom).toBe("rounded");
  });
  it("le fichier canton ne donne qu'une suggestion de 2 semestres", () => {
    expect(loadCatalog().cantons.get("geneve")?.suggestedPeriods).toEqual({ count: 2, weights: [1, 1] });
  });
});

describe("ECG et École de commerce : règles SÉPARÉES du Collège, rien de vérifié", () => {
  const catalog = loadCatalog();
  const ecg = catalog.grading.get("geneve-ecg");
  const commerce = catalog.grading.get("geneve-commerce");
  it("chaque type d'école a ses propres règles (aucune généralisation automatique)", () => {
    expect([...catalog.grading.keys()].sort()).toEqual(["geneve-college", "geneve-commerce", "geneve-ecg", "suisse-generique"]);
    expect(ecg).not.toBe(catalog.grading.get("geneve-college"));
    expect(commerce).not.toBe(catalog.grading.get("geneve-college"));
  });
  it.each([
    ["geneve-ecg", "RECG, art. 14, 17 et 20"],
    ["geneve-commerce", "RCFPCom, art. 21"],
  ])("%s : toutes les règles « à confirmer », avec le règlement à contrôler", (key, reference) => {
    const rules = catalog.grading.get(key);
    expect(rules?.toConfirm).toEqual(RULE_KEYS);
    expect(rules?.source).toContain(reference);
    expect(RULE_KEYS.filter((k) => rules?.status[k].legalSource !== undefined)).toEqual([]);
    expect(rules?.periodTemplate).toBeUndefined();
  });
  it("École de commerce : coefficients par matière (RCFPCom, art. 21), valeurs non vérifiées", () => {
    expect(commerce?.rules.aggregation.subjectWeighting).toBe("weighted");
    expect(commerce?.status["aggregation.subjectWeighting"].note).toMatch(/dispositions internes/);
    expect(ecg?.rules.aggregation.subjectWeighting).toBe("equal");
  });
});

describe("le profil du Collège André-Chavanne", () => {
  const catalog = loadCatalog();
  const school = catalog.schools.get("andre-chavanne");
  it("établissement vérifié, complet, Collège et École de commerce", () => {
    expect(school).toMatchObject({
      name: "Collège et École de commerce André-Chavanne",
      cantonKey: "geneve",
      typeKeys: ["college", "commerce"],
      verified: true,
      complete: true,
      missingSlots: [],
      laterSlotsMissing: false,
    });
  });
  it("11 périodes de H1 (08:15) à H11 (17:45), et 2 pauses", () => {
    expect(school?.slots.map((s) => s.name)).toEqual(["H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8", "H9", "H10", "H11"]);
    expect(school?.slots[0]).toEqual({ name: "H1", start: "08:15", end: "09:00" });
    expect(school?.slots[10]).toEqual({ name: "H11", start: "17:00", end: "17:45" });
    expect(school?.breaks).toEqual([
      { start: "09:50", end: "10:10" },
      { start: "15:05", end: "15:20" },
    ]);
  });
  it.each(["geneve-college", "geneve-commerce"])("se résout avec %s et reçoit les règles de CE type d'école", (type) => {
    const res = resolveProfile(catalog, { cantonKey: "geneve", schoolTypeKey: type, schoolKey: "andre-chavanne" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.school?.key).toBe("andre-chavanne");
      expect(res.officialRules).toBe(catalog.grading.get(type));
    }
  });
  it("refuse l'ECG, que l'établissement ne propose pas", () => {
    expect(resolveProfile(catalog, { cantonKey: "geneve", schoolTypeKey: "geneve-ecg", schoolKey: "andre-chavanne" })).toEqual({
      ok: false,
      reason: "typeNotOfferedBySchool",
    });
  });
});
