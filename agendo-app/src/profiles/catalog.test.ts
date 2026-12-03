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
    expect(catalog.grading.get("suisse")?.toConfirm).toEqual(RULE_KEYS);
  });
});

describe("Genève : règles vérifiées et règles à confirmer", () => {
  const geneve = loadCatalog().grading.get("geneve");
  it("règles vérifiées : échelle, pas des trois arrondis, moyenne générale depuis les notes arrondies", () => {
    const verified = RULE_KEYS.filter((k) => geneve?.status[k].status === "verified");
    expect(verified).toEqual([
      "scale.min",
      "scale.max",
      "scale.step",
      "scale.passing",
      "rounding.period.step",
      "rounding.annual.step",
      "rounding.general.step",
      "aggregation.generalFrom",
    ]);
  });
  it("règles explicitement « à confirmer » : sens des arrondis, arrondis intermédiaires, disciplines, périodes", () => {
    expect(geneve?.toConfirm).toEqual([
      "rounding.period.mode",
      "rounding.annual.mode",
      "rounding.general.mode",
      "aggregation.annualFrom",
      "aggregation.subjectWeighting",
      "aggregation.emptyPeriod",
      "aggregation.emptySubject",
      "periodComputation",
      "generalAverage.excludedCatalogKeys",
      "periodTemplate",
    ]);
    for (const key of geneve?.toConfirm ?? []) expect(geneve?.status[key].note.length).toBeGreaterThan(10);
  });
  it("valeurs conformes au fichier canton validé (1 à 6, demi-point, suffisant 4, dixièmes)", () => {
    expect(geneve?.rules.scale).toEqual({ min: 100, max: 600, step: 50, passing: 400 });
    expect([geneve?.rules.rounding.period.step, geneve?.rules.rounding.annual.step, geneve?.rules.rounding.general.step]).toEqual([10, 10, 10]);
    expect(geneve?.rules.aggregation.generalFrom).toBe("rounded");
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
  it.each(["geneve-college", "geneve-commerce"])("se résout avec %s et reçoit les règles officielles de Genève", (type) => {
    const res = resolveProfile(catalog, { cantonKey: "geneve", schoolTypeKey: type, schoolKey: "andre-chavanne" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.school?.key).toBe("andre-chavanne");
      expect(res.officialRules).toBe(catalog.grading.get("geneve"));
    }
  });
  it("refuse l'ECG, que l'établissement ne propose pas", () => {
    expect(resolveProfile(catalog, { cantonKey: "geneve", schoolTypeKey: "geneve-ecg", schoolKey: "andre-chavanne" })).toEqual({
      ok: false,
      reason: "typeNotOfferedBySchool",
    });
  });
});
