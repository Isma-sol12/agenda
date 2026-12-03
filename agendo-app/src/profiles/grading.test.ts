/* Tests de la séparation règles officielles / préférences de l'élève, et de l'évolution des profils */
import { describe, expect, it } from "vitest";
import { PROFILE_FILES, buildCatalog, loadCatalog, resolveProfile } from "./catalog";
import { OfficialGradingFileSchema, deepFreeze, resolveEffectiveRules, toOfficialGradingRules } from "./grading";
import { SettingsSchema, type StudentGradingPreferences } from "../domain/schemas/settings";
import { computeYear } from "../engine/grades/year";
import { requiredGrade } from "../engine/grades/target";
import { toInteger } from "../engine/grades/fraction";
import { decimalToCenti } from "./schemas";
import { raw } from "../../tests/fixtures/domain";
import { rules } from "../../tests/fixtures/grading-rules";
import type { Centi } from "../domain/schemas/common";

const catalog = loadCatalog();
const geneve = catalog.grading.get("geneve-college");
const c = (n: number) => n as Centi;

describe("règles officielles en lecture seule", () => {
  it("toute modification des règles officielles chargées est impossible", () => {
    expect(Object.isFrozen(geneve)).toBe(true);
    expect(Object.isFrozen(geneve?.rules.rounding.period)).toBe(true);
    expect(() => {
      (geneve?.rules.scale as unknown as { min: number }).min = 0;
    }).toThrow(TypeError);
    expect(() => {
      (geneve?.status["rounding.period.mode"] as unknown as { status: string }).status = "verified";
    }).toThrow(TypeError);
    expect(geneve?.rules.scale.min).toBe(100);
  });
  it("deepFreeze gèle tout, y compris un objet déjà gelé en partie", () => {
    const inner = Object.freeze({ a: { b: 1 } });
    const value = deepFreeze({ inner, list: [{ x: 1 }], n: null });
    expect(Object.isFrozen(value.list[0])).toBe(true);
    expect(deepFreeze(5)).toBe(5);
  });
  it("un fichier de règles sans statut pour chaque règle est refusé", () => {
    const file = structuredClone(PROFILE_FILES.grading["./data/grading/geneve-college.json"]) as { status: Record<string, unknown> };
    Reflect.deleteProperty(file.status, "rounding.period.mode");
    expect(OfficialGradingFileSchema.safeParse(file).success).toBe(false);
    expect(() => toOfficialGradingRules(file)).toThrow();
  });
  it("le modèle de périodes doit avoir un poids par période", () => {
    const file = structuredClone(PROFILE_FILES.grading["./data/grading/geneve-college.json"]) as Record<string, unknown>;
    file["periodTemplate"] = { count: 3, weights: [100, 100] };
    expect(OfficialGradingFileSchema.safeParse(file).success).toBe(false);
  });
});

describe("préférences de l'élève, séparées des règles", () => {
  it("les réglages acceptent des préférences d'affichage et des règles personnelles", () => {
    const custom = rules();
    expect(SettingsSchema.safeParse(raw.settings({ gradingPreferences: { showExactAverages: true }, customGradingRules: custom })).success).toBe(true);
  });
  it("les préférences n'acceptent aucun champ de calcul", () => {
    expect(SettingsSchema.safeParse(raw.settings({ gradingPreferences: { showExactAverages: true, rounding: { step: 50 } } })).success).toBe(false);
    expect(SettingsSchema.safeParse(raw.settings({ gradingRules: rules() })).success).toBe(false);
    // Vérification au niveau des types : une préférence ne peut pas porter de règle
    // @ts-expect-error -- « scale » n'existe pas dans les préférences
    const wrong: StudentGradingPreferences = { showExactAverages: false, scale: { min: 0 } };
    expect(wrong.showExactAverages).toBe(false);
  });
  it("avec un profil officiel, les règles personnelles sont IGNORÉES", () => {
    const settings = SettingsSchema.parse(raw.settings({ customGradingRules: rules({ scale: { min: 0, max: 1000, step: 100, passing: 500 } }) }));
    const effective = resolveEffectiveRules(geneve, settings);
    expect(effective.source).toBe("official");
    expect(effective.source === "official" && effective.rules.scale).toEqual({ min: 100, max: 600, step: 50, passing: 400 });
  });
  it("sans profil officiel : règles personnelles, ou aucune règle", () => {
    const custom = rules({ rounding: { period: { step: 50, mode: "halfUp" } } });
    expect(resolveEffectiveRules(undefined, SettingsSchema.parse(raw.settings({ customGradingRules: custom })))).toEqual({ source: "custom", rules: custom });
    expect(resolveEffectiveRules(undefined, SettingsSchema.parse(raw.settings()))).toEqual({ source: "none" });
    expect(resolveEffectiveRules(undefined, undefined)).toEqual({ source: "none" });
  });
});

describe("le moteur utilise les règles du profil tel quel", () => {
  it("André-Chavanne : règles officielles de Genève dans le moteur (4 · 4,5 → 4,3)", () => {
    const res = resolveProfile(catalog, { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "andre-chavanne" });
    if (!res.ok) throw new Error(res.reason);
    const effective = resolveEffectiveRules(res.officialRules, undefined);
    if (effective.source !== "official") throw new Error(effective.source);
    const year = computeYear(
      { periodWeights: [c(100), c(100)], subjects: [{ key: "maths", weight: c(100), gradesByPeriod: [[{ value: c(400), weight: c(100) }, { value: c(450), weight: c(100) }], []] }] },
      effective.rules,
    );
    expect(toInteger(year.subjects[0]?.periods[0]?.rounded ?? { num: 0n, den: 1n })).toBe(430);
  });
});

describe("évolution des profils sans modifier le moteur", () => {
  /** Un nouveau canton imaginaire, ajouté uniquement par des fichiers JSON. */
  const newCanton = {
    id: "exemplia",
    niveau: "canton",
    nom: "Exemplia",
    exemple: true,
    notes: { systeme: "1-10", min: 1, max: 10, pas: 0.25, suffisant: 5.5, arrondiMatiere: 0.05, arrondiGenerale: 0.5, generaleDepuis: "exactes" },
    semestres: 3,
  };
  const newType = { id: "exemplia-lycee", niveau: "type", canton: "exemplia", nom: "Lycée", exemple: true, matieres: [{ cle: "maths", icone: "📐", couleur: "#22D3EE", annees: [1] }], options: [] };
  const status = (k: string) => [k, { status: "toConfirm", note: "Canton d'exemple pour le test d'évolution." }];
  const newRules = {
    schoolTypeKey: "exemplia-lycee",
    source: "Fichier de test",
    rules: {
      scale: { min: 100, max: 1000, step: 25, passing: 550 },
      rounding: { period: { step: 5, mode: "halfEven" }, annual: { step: 10, mode: "down" }, general: { step: 50, mode: "halfUp" } },
      aggregation: { annualFrom: "exact", generalFrom: "exact", subjectWeighting: "weighted", emptyPeriod: "noResult", emptySubject: "skip" },
    },
    generalAverage: { excludedCatalogKeys: [] },
    periodTemplate: { count: 3, weights: [100, 100, 200] },
    status: Object.fromEntries(
      [
        "scale.min", "scale.max", "scale.step", "scale.passing", "rounding.period.step", "rounding.period.mode", "rounding.annual.step",
        "rounding.annual.mode", "rounding.general.step", "rounding.general.mode", "aggregation.annualFrom", "aggregation.generalFrom",
        "aggregation.subjectWeighting", "aggregation.emptyPeriod", "aggregation.emptySubject", "periodComputation",
        "generalAverage.excludedCatalogKeys", "periodTemplate",
      ].map(status),
    ),
  };
  it("un canton, un type et des règles ajoutés par fichiers : catalogue cohérent et moteur inchangé", () => {
    const files = structuredClone(PROFILE_FILES);
    files.cantons["./data/cantons/exemplia.json"] = newCanton;
    files.schoolTypes["./data/school-types/exemplia-lycee.json"] = newType;
    files.grading["./data/grading/exemplia-lycee.json"] = newRules;
    const { catalog: extended, issues } = buildCatalog(files);
    expect(issues).toEqual([]);
    const res = resolveProfile(extended, { cantonKey: "exemplia", schoolTypeKey: "exemplia-lycee" });
    if (!res.ok || res.officialRules === undefined) throw new Error("profil non résolu");
    const r = resolveEffectiveRules(res.officialRules, undefined);
    if (r.source !== "official") throw new Error(r.source);
    // Échelle 1–10 au quart de point, 3 périodes de poids 1 · 1 · 2 : le même moteur calcule tout
    const year = {
      periodWeights: [c(100), c(100), c(200)],
      subjects: [{ key: "maths", weight: c(100), gradesByPeriod: [[{ value: c(725), weight: c(100) }], [{ value: c(800), weight: c(100) }], [{ value: c(900), weight: c(100) }]] }],
    };
    const result = computeYear(year, r.rules);
    expect(toInteger(result.subjects[0]?.annual?.rounded ?? { num: 0n, den: 1n })).toBe(830); // (7,25 + 8 + 2 × 9)/4 = 8,3125 → 8,3 (vers le bas)
    expect(requiredGrade(year, { subjectKey: "maths", periodIndex: 2, weight: c(100) }, { level: { kind: "annual", subjectKey: "maths" }, value: c(850) }, r.rules)).toMatchObject({
      status: "reachable",
    });
  });
  it("decimalToCenti convertit exactement les nombres des fichiers", () => {
    expect([0.1, 0.5, 1, 4, 5.5, 0.05, 0.25].map(decimalToCenti)).toEqual([10, 50, 100, 400, 550, 5, 25]);
    expect(() => decimalToCenti(0.001)).toThrow(RangeError);
  });
});
