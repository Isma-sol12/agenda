/* Tests de chaque contrôle de cohérence, sur des fichiers volontairement faux */
import { describe, expect, it } from "vitest";
import { PROFILE_FILES, buildCatalog, loadCatalog, resolveProfile, schoolTypeKey, type CatalogIssueCode, type ProfileFiles } from "./catalog";

type Json = Record<string, unknown>;
const clone = <T,>(v: T): T => structuredClone(v);
const C = "./data/cantons/";
const T = "./data/school-types/";
const S = "./data/schools/";
const G = "./data/grading/";

/** Copie modifiable des vrais fichiers. */
function files(): ProfileFiles {
  return clone(PROFILE_FILES);
}
/** Élément d'une liste, avec erreur explicite s'il manque. */
function at(list: Json[], i: number): Json {
  const v = list[i];
  if (v === undefined) throw new Error(`élément ${String(i)} absent`);
  return v;
}
const get = (group: Record<string, unknown>, path: string) => group[path] as Json;
const codes = (f: ProfileFiles) => buildCatalog(f).issues.map((i) => i.code);
const expectIssue = (f: ProfileFiles, code: CatalogIssueCode, detail?: string) =>
  expect(buildCatalog(f).issues).toContainEqual(expect.objectContaining(detail === undefined ? { code } : { code, detail }));

describe("contrôles des fichiers", () => {
  it("fichier invalide (champ inconnu, icône piégée, couleur piégée, heure invalide)", () => {
    const f = files();
    get(f.cantons, `${C}geneve.json`)["inconnu"] = 1;
    at(get(f.schoolTypes, `${T}geneve-college.json`)["matieres"] as Json[], 0)["icone"] = "<img src=x onerror=alert(1)>";
    at(get(f.schoolTypes, `${T}geneve-ecg.json`)["options"] as Json[], 0)["couleur"] = "red;background:url(x)";
    (get(f.schools, `${S}calvin.json`)["pauses"] as Json[]).push({ debut: "25:00", fin: "26:00" });
    get(f.grading, `${G}suisse-generique.json`)["status"] = {};
    const issues = buildCatalog(f).issues.filter((i) => i.code === "invalidFile").map((i) => i.file);
    expect(issues.sort()).toEqual([`${C}geneve.json`, `${G}suisse-generique.json`, `${S}calvin.json`, `${T}geneve-college.json`, `${T}geneve-ecg.json`].sort());
    // Le canton invalide n'est pas chargé : ses règles deviennent orphelines
    expect(codes(f)).toContain("orphanGrading");
  });
  it("nom de fichier différent de l'identifiant, identifiant en double", () => {
    const f = files();
    f.schools[`${S}copie.json`] = clone(get(f.schools, `${S}calvin.json`));
    expectIssue(f, "fileNameMismatch", "calvin");
    expectIssue(f, "duplicateKey", "calvin");
    const g = files();
    g.grading[`${G}autre-nom.json`] = g.grading[`${G}suisse-generique.json`];
    Reflect.deleteProperty(g.grading, `${G}suisse-generique.json`);
    expectIssue(g, "fileNameMismatch", "suisse-generique");
  });
  it("loadCatalog refuse un catalogue incohérent au lieu de l'utiliser", () => {
    const f = files();
    get(f.cantons, `${C}geneve.json`)["inconnu"] = 1;
    expect(() => loadCatalog(f)).toThrow(/Profils incohérents/);
  });
});

describe("contrôles des règles officielles", () => {
  it("règles d'un type inconnu ou sans canton (« Autre ») : orphelines", () => {
    const f = files();
    f.grading[`${G}autre.json`] = { ...clone(get(f.grading, `${G}suisse-generique.json`)), schoolTypeKey: "autre" };
    f.grading[`${G}geneve-gymnase.json`] = { ...clone(get(f.grading, `${G}suisse-generique.json`)), schoolTypeKey: "geneve-gymnase" };
    expect(buildCatalog(f).issues).toEqual([
      { code: "orphanGrading", file: `${G}autre.json`, detail: "autre" },
      { code: "orphanGrading", file: `${G}geneve-gymnase.json`, detail: "geneve-gymnase" },
    ]);
  });
  it("une discipline exclue doit exister dans CE type d'école, pas seulement dans le canton", () => {
    const f = files();
    const college = get(f.grading, `${G}geneve-college.json`);
    ((college["status"] as Json)["generalAverage.excludedCatalogKeys"] as Json)["status"] = "toConfirm";
    // « comptabilite » existe à l'École de commerce, mais pas dans l'exemple du Collège
    college["generalAverage"] = { excludedCatalogKeys: ["comptabilite"] };
    expect(buildCatalog(f).issues).toEqual([{ code: "unknownCatalogKey", file: `${G}geneve-college.json`, detail: "comptabilite" }]);
    const commerce = get(f.grading, `${G}geneve-commerce.json`);
    commerce["generalAverage"] = { excludedCatalogKeys: ["comptabilite"] };
    expect(codes(f)).toEqual(["unknownCatalogKey"]); // accepté pour le commerce
  });
  it("type d'école sans règles", () => {
    const f = files();
    Reflect.deleteProperty(f.grading, `${G}geneve-college.json`);
    expectIssue(f, "missingGrading");
  });
  it("une règle qui contredit le fichier canton validé est refusée", () => {
    for (const [mutate, detail] of [
      [(r: Json) => ((r["scale"] as Json)["min"] = 0), "scale.min"],
      [(r: Json) => ((r["scale"] as Json)["max"] = 1000), "scale.max"],
      [(r: Json) => ((r["scale"] as Json)["step"] = 25), "scale.step"],
      [(r: Json) => ((r["scale"] as Json)["passing"] = 350), "scale.passing"],
      [(r: Json) => (((r["rounding"] as Json)["period"] as Json)["step"] = 50), "rounding.period.step"],
      [(r: Json) => (((r["rounding"] as Json)["general"] as Json)["step"] = 50), "rounding.general.step"],
      [(r: Json) => ((r["aggregation"] as Json)["generalFrom"] = "exact"), "aggregation.generalFrom"],
    ] as const) {
      const f = files();
      mutate(get(f.grading, `${G}geneve-college.json`)["rules"] as Json);
      expectIssue(f, "gradingMismatch", detail);
    }
  });
  it("arrondi annuel comparé seulement si le fichier canton le donne", () => {
    const f = files();
    (((get(f.grading, `${G}geneve-college.json`)["rules"] as Json)["rounding"] as Json)["annual"] as Json)["step"] = 50;
    expectIssue(f, "gradingMismatch", "rounding.annual.step");
    const g = files();
    (((get(g.grading, `${G}suisse-generique.json`)["rules"] as Json)["rounding"] as Json)["annual"] as Json)["step"] = 50;
    expect(codes(g)).toEqual([]); // absent de suisse.json : pas de comparaison possible
  });
  it("modèle de périodes imposé : nombre et poids comparés au fichier canton", () => {
    const f = files();
    get(f.grading, `${G}suisse-generique.json`)["periodTemplate"] = { count: 3, weights: [100, 100, 100] };
    expectIssue(f, "gradingMismatch", "periodTemplate");
    // Genève donne des poids (1, 1) : un modèle aux poids différents est refusé
    const g = files();
    const geneve = get(g.grading, `${G}geneve-college.json`);
    geneve["periodTemplate"] = { count: 2, weights: [100, 200] };
    ((geneve["status"] as Json)["periodTemplate"] as Json)["status"] = "toConfirm";
    expect(buildCatalog(g).issues).toEqual([{ code: "gradingMismatch", file: `${G}geneve-college.json`, detail: "periodTemplate.weights" }]);
    geneve["periodTemplate"] = { count: 2, weights: [100, 100] };
    expect(codes(g)).toEqual([]);
  });
  it("une règle « vérifiée » doit citer son texte officiel", () => {
    const f = files();
    const status = get(f.grading, `${G}geneve-college.json`)["status"] as Json;
    (status["rounding.period.mode"] as Json)["status"] = "verified";
    Reflect.deleteProperty(status["scale.min"] as Json, "legalSource");
    expect(buildCatalog(f).issues.filter((i) => i.code === "verifiedWithoutSource").map((i) => i.detail)).toEqual(["scale.min", "rounding.period.mode"]);
  });
  it("« non imposé » réservé aux règles configurables, et sans valeur imposée", () => {
    const f = files();
    ((get(f.grading, `${G}geneve-college.json`)["status"] as Json)["rounding.period.mode"] as Json)["status"] = "notImposed";
    expectIssue(f, "notImposedConflict", "rounding.period.mode");
    const g = files();
    get(g.grading, `${G}geneve-college.json`)["periodTemplate"] = { count: 2, weights: [100, 100] };
    expect(buildCatalog(g).issues).toEqual([{ code: "notImposedConflict", file: `${G}geneve-college.json`, detail: "periodTemplate" }]);
    const h = files();
    get(h.grading, `${G}geneve-college.json`)["generalAverage"] = { excludedCatalogKeys: ["sport"] };
    expect(buildCatalog(h).issues).toEqual([{ code: "notImposedConflict", file: `${G}geneve-college.json`, detail: "generalAverage.excludedCatalogKeys" }]);
  });
  it("aucune règle « vérifiée » pour un canton d'exemple", () => {
    const f = files();
    ((get(f.grading, `${G}suisse-generique.json`)["status"] as Json)["scale.min"] as Json)["status"] = "verified";
    expectIssue(f, "exampleVerified", "scale.min");
  });
  it("une discipline exclue doit exister dans un type d'école du canton", () => {
    const f = files();
    get(f.grading, `${G}suisse-generique.json`)["generalAverage"] = { excludedCatalogKeys: ["francais", "astrologie"] };
    expect(buildCatalog(f).issues).toEqual([{ code: "unknownCatalogKey", file: `${G}suisse-generique.json`, detail: "astrologie" }]);
  });
});

describe("contrôles des types d'école", () => {
  it("canton inconnu, matière en double, degré au-delà du nombre d'années", () => {
    const f = files();
    const t = get(f.schoolTypes, `${T}geneve-ecg.json`);
    t["canton"] = "vaud";
    const subjects = t["matieres"] as Json[];
    subjects.push(clone(at(subjects, 0)));
    at(t["options"] as Json[], 0)["annees"] = [1, 5];
    expectIssue(f, "unknownCanton", "vaud");
    expectIssue(f, "duplicateSubject", "francais");
    expectIssue(f, "yearOutOfRange", "musique");
  });
});

describe("contrôles des établissements", () => {
  const school = (f: ProfileFiles, key: string) => get(f.schools, `${S}${key}.json`);
  it("canton et type inconnus", () => {
    const f = files();
    school(f, "calvin")["canton"] = "vaud";
    school(f, "voltaire")["types"] = ["college", "gymnase"];
    expectIssue(f, "unknownCanton", "vaud");
    expectIssue(f, "unknownSchoolType", "gymnase");
    expectIssue(f, "unknownSchoolType", "college"); // vaud-college n'existe pas
  });
  it("période inversée, désordre, superposition", () => {
    const f = files();
    const slots = school(f, "andre-chavanne")["periodes"] as Json[];
    at(slots, 0)["fin"] = "08:00";
    expectIssue(f, "invalidSlot", "H1");
    const g = files();
    const s2 = school(g, "andre-chavanne")["periodes"] as Json[];
    [s2[0], s2[1]] = [at(s2, 1), at(s2, 0)];
    expectIssue(g, "unsortedSlots");
    const h = files();
    at(school(h, "andre-chavanne")["periodes"] as Json[], 1)["debut"] = "08:30";
    expectIssue(h, "overlappingSlots");
  });
  it("noms des périodes : doublon, format, trou dans la suite", () => {
    for (const mutate of [
      (s: Json[]) => (at(s, 1)["nom"] = "H1"),
      (s: Json[]) => (at(s, 1)["nom"] = "Période 2"),
      (s: Json[]) => (at(s, 1)["nom"] = "H12"),
      (s: Json[]) => (at(s, 0)["nom"] = "H0"),
    ]) {
      const f = files();
      mutate(school(f, "andre-chavanne")["periodes"] as Json[]);
      expectIssue(f, "slotNames");
    }
    // Sismondi : H4 et H5 déclarées manquantes, la suite H1…H8 est complète
    expect(codes(files())).not.toContain("slotNames");
    const g = files();
    school(g, "sismondi")["periodesManquantes"] = ["H4"];
    expectIssue(g, "slotNames");
  });
  it("pause inversée ou superposée à une période", () => {
    const f = files();
    (school(f, "andre-chavanne")["pauses"] as Json[]).push({ debut: "08:30", fin: "08:40" }, { debut: "18:00", fin: "17:50" });
    expect(buildCatalog(f).issues.filter((i) => i.code === "invalidBreak").map((i) => i.detail)).toEqual(["08:30-08:40", "18:00-17:50"]);
  });
  it("« complet » doit correspondre aux données, et « vérifié » exige « complet »", () => {
    const f = files();
    school(f, "calvin")["complet"] = true;
    expectIssue(f, "inconsistentCompleteness");
    const g = files();
    school(g, "andre-chavanne")["suiteManquante"] = true;
    expect(buildCatalog(g).issues.map((i) => i.code).sort()).toEqual(["inconsistentCompleteness"]);
    const h = files();
    Object.assign(school(h, "candolle"), { verifie: true });
    expectIssue(h, "verifiedIncomplete");
  });
});

describe("resolveProfile", () => {
  const catalog = loadCatalog();
  it("canton → type → établissement cohérents", () => {
    expect(resolveProfile(catalog, { cantonKey: "geneve", schoolTypeKey: "geneve-ecg", schoolKey: "ella-maillart" })).toMatchObject({ ok: true });
    expect(resolveProfile(catalog, { cantonKey: "geneve", schoolTypeKey: "geneve-college" })).toMatchObject({ ok: true });
    expect(resolveProfile(catalog, { cantonKey: "suisse", schoolTypeKey: "suisse-generique" })).toMatchObject({ ok: true });
  });
  it("« Autre » : pas de canton, pas de règles officielles (règles personnelles)", () => {
    const res = resolveProfile(catalog, { cantonKey: "other", schoolTypeKey: "autre" });
    expect(res).toMatchObject({ ok: true });
    expect(res.ok && (res.canton ?? res.officialRules ?? res.school)).toBeUndefined();
  });
  it.each([
    ["type inconnu", { cantonKey: "geneve", schoolTypeKey: "geneve-gymnase" }, "unknownSchoolType"],
    ["canton inconnu avec un type cantonal", { cantonKey: "vaud", schoolTypeKey: "geneve-college" }, "unknownCanton"],
    ["type d'un autre canton", { cantonKey: "suisse", schoolTypeKey: "geneve-college" }, "schoolTypeNotInCanton"],
    ["« Autre » dans un canton", { cantonKey: "geneve", schoolTypeKey: "autre" }, "schoolTypeNotInCanton"],
    ["établissement inconnu", { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "lycee-x" }, "unknownSchool"],
    ["établissement d'un autre canton", { cantonKey: "suisse", schoolTypeKey: "suisse-generique", schoolKey: "calvin" }, "schoolNotInCanton"],
    ["établissement sans canton (« Autre »)", { cantonKey: "other", schoolTypeKey: "autre", schoolKey: "calvin" }, "schoolNotInCanton"],
    ["type non proposé par l'établissement", { cantonKey: "geneve", schoolTypeKey: "geneve-commerce", schoolKey: "calvin" }, "typeNotOfferedBySchool"],
  ])("refuse : %s", (_, selection, reason) => expect(resolveProfile(catalog, selection)).toEqual({ ok: false, reason }));
  it("schoolTypeKey", () => expect(schoolTypeKey("geneve", "ecg")).toBe("geneve-ecg"));
});
