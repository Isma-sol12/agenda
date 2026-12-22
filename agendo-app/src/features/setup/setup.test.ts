/* Tests de la logique de configuration (étape 3.1) : choix, contrôles, résumé honnête des règles, année, matières */
import { describe, expect, it } from "vitest";
import { make } from "../../../tests/fixtures/domain";
import { loadCatalog, resolveProfile } from "../../profiles/catalog";
import type { SchoolProfile } from "../../profiles/schemas";
import type { Color, Icon, LocalDate } from "../../domain/schemas/common";
import {
  cantonChoices,
  catalogPicks,
  checkFirstName,
  checkSchool,
  checkYear,
  gradeLevelChoices,
  OTHER_CANTON,
  OTHER_SCHOOL_TYPE,
  resizePeriods,
  rulesSummary,
  rulesSummaryLines,
  schoolChoices,
  schoolTypeChoices,
  schoolValuesOf,
  splitPeriods,
  subjectDraftOf,
  suggestYearLabel,
  yearValuesOf,
  type SchoolValues,
  type YearValues,
} from "./setup";

const catalog = loadCatalog();
const school = (o: Partial<SchoolValues> = {}): SchoolValues => ({ cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "andre-chavanne", customSchoolName: "", gradeLevel: 2, ...o });
const resolved = (v: SchoolValues) => {
  const r = resolveProfile(catalog, { cantonKey: v.cantonKey, schoolTypeKey: v.schoolTypeKey, schoolKey: v.schoolKey });
  if (!r.ok) throw new Error("profil introuvable");
  return r;
};
const year = (o: Partial<YearValues> = {}): YearValues => ({
  label: "2026-2027",
  start: "2026-08-24",
  end: "2027-06-25",
  periods: [
    { start: "2026-08-24", end: "2027-01-29" },
    { start: "2027-02-01", end: "2027-06-25" },
  ],
  ...o,
});

describe("choix de l'école", () => {
  it("cantons du catalogue puis « Autre canton »", () => {
    expect(cantonChoices(catalog).map((c) => c.key)).toEqual(["geneve", "suisse", OTHER_CANTON]);
    expect(cantonChoices(catalog).at(-1)?.label).toBe("Autre canton");
  });
  it("types d'école du canton ; « Autre canton » → types sans canton", () => {
    expect(schoolTypeChoices(catalog, "geneve").map((s) => s.key)).toEqual(["geneve-college", "geneve-commerce", "geneve-ecg"]);
    expect(schoolTypeChoices(catalog, OTHER_CANTON).map((s) => s.key)).toEqual([OTHER_SCHOOL_TYPE]);
    expect(schoolTypeChoices(catalog, "inconnu")).toEqual([]);
  });
  it("établissements qui proposent ce type, triés par nom (« Collège et ECG… » avant « ECG… »)", () => {
    const ecg = schoolChoices(catalog, "geneve", "geneve-ecg").map((s) => s.key);
    expect(ecg).toEqual(["madame-de-stael", "ella-maillart", "henry-dunant", "jean-piaget", "aimee-stitelmann"]);
    expect(schoolChoices(catalog, "suisse", "suisse-generique")).toEqual([]);
  });
  it("ordre français inchangé : tous les établissements du catalogue, comme avec l'ancien tri (localeCompare « fr »)", () => {
    let compared = 0;
    for (const type of catalog.schoolTypes.values()) {
      if (type.cantonKey === undefined) continue;
      const names = schoolChoices(catalog, type.cantonKey, type.key).map((s) => s.name);
      expect(names, type.key).toEqual([...names].sort((a, b) => a.localeCompare(b, "fr")));
      compared += names.length;
    }
    // garde-fou : des noms ont réellement été comparés (une clé de type fausse donnerait des listes vides)
    expect(compared).toBeGreaterThan(10);
  });
  it("tri par nom d'affichage : sans tenir compte des accents ni de la casse, nombres lus comme des nombres", () => {
    const base = catalog.schools.get("calvin") as SchoolProfile;
    const fake = (key: string, name: string): [string, SchoolProfile] => [key, { ...base, key, name }];
    const custom = { ...catalog, schools: new Map([fake("a", "Lycée 10"), fake("b", "Lycée 2"), fake("c", "école Zéro"), fake("d", "Ecole Alpha"), fake("e", "Émile")]) };
    expect(schoolChoices(custom, "geneve", "geneve-college").map((s) => s.name)).toEqual(["Ecole Alpha", "école Zéro", "Émile", "Lycée 2", "Lycée 10"]);
  });
  it("degrés : durée du type d'école, sinon 1 à 8 (rien de supposé au-delà)", () => {
    expect(gradeLevelChoices(catalog.schoolTypes.get("geneve-college"))).toEqual([1, 2, 3, 4]);
    expect(gradeLevelChoices(catalog.schoolTypes.get(OTHER_SCHOOL_TYPE))).toHaveLength(8);
    expect(gradeLevelChoices(undefined)).toHaveLength(8);
  });
});

describe("contrôle de l'école", () => {
  it("établissement de la liste : profil prêt", () => {
    expect(checkSchool(catalog, school())).toEqual({ ok: true, fields: { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "andre-chavanne", gradeLevel: 2 } });
  });
  it("établissement saisi (espaces nettoyés)", () => {
    const checked = checkSchool(catalog, school({ cantonKey: OTHER_CANTON, schoolTypeKey: OTHER_SCHOOL_TYPE, schoolKey: undefined, customSchoolName: "  Lycée   du Lac " }));
    expect(checked).toEqual({ ok: true, fields: { cantonKey: OTHER_CANTON, schoolTypeKey: OTHER_SCHOOL_TYPE, customSchoolName: "Lycée du Lac", gradeLevel: 2 } });
  });
  it("tout manque : une erreur par champ", () => {
    const checked = checkSchool(catalog, { cantonKey: "", schoolTypeKey: "", customSchoolName: " " });
    expect(checked).toEqual({ ok: false, errors: { cantonKey: "Choisis un canton.", schoolTypeKey: "Choisis un type d'école.", school: "Choisis ton établissement ou écris son nom.", gradeLevel: "Choisis ton année d'études." } });
  });
  it("nom trop long", () => {
    const checked = checkSchool(catalog, school({ schoolKey: undefined, customSchoolName: "x".repeat(61) }));
    expect(checked).toEqual({ ok: false, errors: { school: "60 caractères au maximum." } });
  });
  it("combinaison impossible (établissement d'un autre type) : refusée", () => {
    expect(checkSchool(catalog, school({ schoolTypeKey: "geneve-ecg", schoolKey: "calvin" }))).toEqual({ ok: false, errors: { school: "Ce type d'école ne correspond pas à ce canton." } });
  });
  it("valeurs du formulaire depuis un profil enregistré", () => {
    expect(schoolValuesOf(make.profile({ cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "calvin", gradeLevel: 1 }))).toEqual(school({ schoolKey: "calvin", gradeLevel: 1 }));
    expect(schoolValuesOf(make.profile({ schoolKey: undefined, customSchoolName: "Lycée" }))).toMatchObject({ schoolKey: undefined, customSchoolName: "Lycée" });
  });
});

describe("prénom facultatif", () => {
  it("vide accepté ; espaces nettoyés ; trop long refusé", () => {
    expect(checkFirstName("   ")).toEqual({ ok: true, firstName: undefined });
    expect(checkFirstName("  Léa  Marie ")).toEqual({ ok: true, firstName: "Léa Marie" });
    expect(checkFirstName("x".repeat(31))).toEqual({ ok: false, error: "30 caractères au maximum." });
  });
});

describe("ce qu'Agendo sait des règles : jamais « officiel » sans vérification", () => {
  it("Collège + André-Chavanne : vérifiées, à confirmer et non imposées comptées ; horaire vérifié", () => {
    const summary = rulesSummary(resolved(school()));
    expect(summary).toEqual({ official: true, example: false, verified: 10, toConfirm: 5, notImposed: 3, scheduleVerified: true });
    expect(rulesSummaryLines(summary)).toEqual(["Règles vérifiées : 10 · à confirmer : 5 · laissées à ton choix : 3.", "L'horaire de ton établissement a été vérifié."]);
  });
  it("ECG : aucune règle vérifiée, tout est « à confirmer »", () => {
    const summary = rulesSummary(resolved(school({ schoolTypeKey: "geneve-ecg", schoolKey: "ella-maillart" })));
    expect(summary).toMatchObject({ verified: 0, toConfirm: 18, scheduleVerified: false });
    expect(rulesSummaryLines(summary)).toEqual(["Aucune règle vérifiée pour l'instant (18 à confirmer) : rien n'est présenté comme officiel.", "Horaire et vacances : à saisir toi-même pour l'instant."]);
  });
  it("Commerce : aucune règle vérifiée non plus", () => {
    expect(rulesSummary(resolved(school({ schoolTypeKey: "geneve-commerce", schoolKey: "nicolas-bouvier" }))).verified).toBe(0);
  });
  it("canton d'exemple : signalé comme tel", () => {
    const lines = rulesSummaryLines(rulesSummary(resolved(school({ cantonKey: "suisse", schoolTypeKey: "suisse-generique", schoolKey: undefined }))));
    expect(lines).toContain("Ce canton est un exemple : ses données ne sont pas officielles.");
  });
  it("« Autre » : aucune règle connue", () => {
    const summary = rulesSummary(resolved(school({ cantonKey: OTHER_CANTON, schoolTypeKey: OTHER_SCHOOL_TYPE, schoolKey: undefined })));
    expect(summary).toEqual({ official: false, example: false, verified: 0, toConfirm: 0, notImposed: 0, scheduleVerified: undefined });
    expect(rulesSummaryLines(summary)).toEqual(["Aucune règle connue : tu configures tout toi-même."]);
  });
});

describe("année scolaire", () => {
  it("libellé proposé selon la date du jour (bascule en juillet)", () => {
    expect(suggestYearLabel("2026-12-03" as LocalDate)).toBe("2026-2027");
    expect(suggestYearLabel("2027-03-01" as LocalDate)).toBe("2026-2027");
    expect(suggestYearLabel("2027-07-01" as LocalDate)).toBe("2027-2028");
  });
  it("découpage égal, périodes consécutives couvrant l'année", () => {
    expect(splitPeriods("2026-08-24", "2027-06-25", 2)).toEqual([
      { start: "2026-08-24", end: "2027-01-23" },
      { start: "2027-01-24", end: "2027-06-25" },
    ]);
    const three = splitPeriods("2026-08-24", "2027-06-25", 3);
    expect(three[0]?.start).toBe("2026-08-24");
    expect(three[2]?.end).toBe("2027-06-25");
  });
  it("sans dates valides : périodes vides à remplir", () => {
    expect(splitPeriods("", "2027-06-25", 2)).toEqual([{ start: "", end: "" }, { start: "", end: "" }]);
    expect(splitPeriods("2027-06-25", "2026-08-24", 1)).toEqual([{ start: "", end: "" }]);
  });
  it("changer le nombre de périodes garde l'identifiant, le nom et le poids des premières", () => {
    const values = year({ periods: [{ id: make.period().id, label: "Automne", weight: 200, start: "2026-08-24", end: "2027-01-29" }] });
    const resized = resizePeriods(values, 2);
    expect(resized[0]).toMatchObject({ id: values.periods[0]?.id, label: "Automne", weight: 200, start: "2026-08-24" });
    expect(resized[1]).toEqual({ start: "2027-01-24", end: "2027-06-25" });
    expect(resizePeriods(values, 0)).toEqual([]);
  });
  it("année valide → plan (identifiants, libellés et poids gardés)", () => {
    const id = make.year().id;
    const pid = make.period().id;
    const checked = checkYear(year({ id, label: "  2026   2027 ", periods: [{ id: pid, label: "S1", weight: 150, start: "2026-08-24", end: "2027-01-29" }, { start: "2027-02-01", end: "2027-06-25" }] }));
    expect(checked).toEqual({
      ok: true,
      plan: { id, label: "2026 2027", start: "2026-08-24", end: "2027-06-25", periods: [{ id: pid, label: "S1", weight: 150, start: "2026-08-24", end: "2027-01-29" }, { start: "2027-02-01", end: "2027-06-25" }] },
    });
  });
  it("libellé, dates et nombre de périodes manquants", () => {
    expect(checkYear({ label: " ", start: "", end: "", periods: [] })).toEqual({
      ok: false,
      errors: { label: "Donne un nom à l'année.", start: "Indique une date.", end: "Indique une date.", periods: "Choisis le nombre de périodes." },
    });
  });
  it("libellé trop long ; fin avant le début", () => {
    expect(checkYear(year({ label: "x".repeat(21), end: "2026-08-01", periods: [{ start: "2026-08-24", end: "2026-09-01" }] }))).toMatchObject({
      ok: false,
      errors: { label: "20 caractères au maximum.", end: "La fin doit venir après le début." },
    });
  });
  it("chaque période : dates, ordre, dans l'année, sans chevauchement", () => {
    const checked = checkYear(
      year({
        periods: [
          { start: "", end: "2026-09-01" },
          { start: "2026-10-01", end: "2026-09-01" },
          { start: "2026-08-01", end: "2026-09-01" },
          { start: "2026-09-02", end: "2026-12-01" },
          { start: "2026-11-01", end: "2027-01-01" },
        ],
      }),
    );
    expect(checked).toEqual({
      ok: false,
      errors: {
        periodFields: {
          0: "Dates de la période à compléter au format JJ.MM.AAAA.",
          1: "La fin doit venir après le début.",
          2: "La période doit rester dans l'année.",
          4: "Cette période chevauche la précédente.",
        },
      },
    });
  });
  it("date incomplète ou impossible : format rappelé (vide : date manquante)", () => {
    expect(checkYear(year({ start: "24.08.20", end: "2027-02-30" }))).toMatchObject({
      ok: false,
      errors: { start: "Date invalide : écris-la au format JJ.MM.AAAA (par exemple 24.08.2026).", end: "Date invalide : écris-la au format JJ.MM.AAAA (par exemple 24.08.2026)." },
    });
  });
  it("une date d'année invalide n'empêche pas le contrôle des périodes", () => {
    expect(checkYear(year({ start: "" }))).toEqual({ ok: false, errors: { start: "Indique une date." } });
  });
  it("valeurs du formulaire depuis une année enregistrée", () => {
    const y = make.year();
    const p = make.period({ yearId: y.id, label: "Automne" });
    expect(yearValuesOf(y, [p])).toEqual({ id: y.id, label: y.label, start: y.start, end: y.end, periods: [{ id: p.id, label: "Automne", weight: 100, start: p.start, end: p.end }] });
  });
});

describe("matières du catalogue", () => {
  const college = catalog.schoolTypes.get("geneve-college");
  it("principales du degré d'abord, puis options ; déjà ajoutées marquées", () => {
    const picks = catalogPicks(college, 1, [make.subject({ catalogKey: "maths" }), make.subject({ catalogKey: undefined, customName: "Robotique" })]);
    expect(picks.filter((p) => p.main).map((p) => p.key)).toEqual(["francais", "allemand", "anglais", "maths", "biologie", "chimie", "physique", "histoire", "geographie", "arts_visuels", "musique", "sport"]);
    expect(picks.filter((p) => !p.main).map((p) => p.key)).toEqual(["latin", "italien", "espagnol", "economie_droit", "informatique"]);
    expect(picks.find((p) => p.key === "maths")?.alreadyAdded).toBe(true);
    expect(picks.find((p) => p.key === "francais")).toMatchObject({ alreadyAdded: false, color: expect.any(String), icon: expect.any(String) });
  });
  it("sans degré : toutes ; sans type : aucune ; une option déjà principale n'est pas répétée", () => {
    const all = catalogPicks(college, undefined, []);
    expect(new Set(all.map((p) => p.key)).size).toBe(all.length);
    expect(all.length).toBeGreaterThan(catalogPicks(college, 1, []).length - 1);
    expect(catalogPicks(undefined, 1, [])).toEqual([]);
    const fake = { ...(college as NonNullable<typeof college>), options: (college as NonNullable<typeof college>).subjects.slice(0, 1) };
    expect(catalogPicks(fake, undefined, []).filter((p) => !p.main)).toEqual([]);
  });
  it("brouillon de matière : du catalogue ou créée, comptée dans la moyenne générale", () => {
    expect(subjectDraftOf({ catalogKey: "maths", color: "#22D3EE" as Color, icon: "📐" as Icon })).toEqual({ catalogKey: "maths", color: "#22D3EE" as Color, icon: "📐", countsInGeneralAverage: true });
    expect(subjectDraftOf({ customName: "Robotique", color: "#22D3EE" as Color, icon: "💻" as Icon })).toEqual({ customName: "Robotique", color: "#22D3EE" as Color, icon: "💻", countsInGeneralAverage: true });
  });
});
