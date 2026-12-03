/* Tests des moyennes d'une année (matières, périodes, générale) à partir des données */
import { describe, expect, it } from "vitest";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import type { Id } from "../../domain/schemas/common";
import type { Subject } from "../../domain/schemas/subject";
import { toInteger, type Fraction } from "../../engine/grades/fraction";
import type { AverageResult } from "../../engine/grades/averages";
import { loadCatalog } from "../../profiles/catalog";
import { resolveEffectiveRules, type OfficialGradingRules } from "../../profiles/grading";
import { deleted, make, uuid } from "../../../tests/fixtures/domain";
import { rules } from "../../../tests/fixtures/grading-rules";
import { isCounted, subjectAverages, yearAverages, type YearAverages } from "./averages";

const catalog = loadCatalog();
const college = resolveEffectiveRules(catalog.grading.get("geneve-college"), undefined);
const commerce = resolveEffectiveRules(catalog.grading.get("geneve-commerce"), undefined);
/** Valeur arrondie en centièmes (430 = 4,3), null sans moyenne. */
const r = (a: AverageResult | null | undefined) => (a === null || a === undefined ? null : toInteger(a.rounded as Fraction));
const ok = (res: YearAverages) => {
  if (res.status !== "ok") throw new Error(res.status);
  return res;
};

/** Une année, 2 périodes de poids égal (aucun nombre n'est imposé), maths et français. */
function gradesData() {
  const year = make.year();
  const oldYear = make.year({ label: "2025-2026", start: "2025-08-25", end: "2026-06-26" });
  const p1 = make.period({ yearId: year.id, order: 1, start: "2026-08-24", end: "2027-01-22" });
  const p2 = make.period({ yearId: year.id, order: 2, start: "2027-01-25", end: "2027-06-25" });
  const oldPeriod = make.period({ yearId: oldYear.id, order: 1, start: "2025-08-25", end: "2026-06-26" });
  const maths = make.subject();
  const french = make.subject({ catalogKey: "francais", createdAt: "2026-08-20T09:00:00.000Z", updatedAt: "2026-08-20T09:00:00.000Z" });
  const g = (subject: Subject, periodId: Id, value: number, o: Record<string, unknown> = {}) => make.grade({ subjectId: subject.id, periodId, value, ...o });
  const data: Dataset = {
    ...emptyDataset(),
    years: [year, oldYear],
    periods: [p2, p1, oldPeriod], // désordre volontaire : l'ordre vient des numéros
    subjects: [maths, french],
    grades: [g(maths, p1.id, 400), g(maths, p1.id, 450), g(maths, p2.id, 500), g(french, p1.id, 550), g(maths, oldPeriod.id, 100)],
  };
  return { data, year, oldYear, p1, p2, maths, french, g };
}

describe("yearAverages : Collège de Genève", () => {
  it("périodes au dixième, annuelle depuis les périodes arrondies, générale à poids égal", () => {
    const { data, year, p1, p2, maths, french } = gradesData();
    const res = ok(yearAverages(data, year.id, college));
    expect(res.periods.map((p) => p.id)).toEqual([p1.id, p2.id]);
    expect(res.rulesSource).toBe("official");
    expect(res.subjects.map((s) => s.subject.id)).toEqual([maths.id, french.id]);
    const [m, f] = res.subjects;
    expect(m?.periods.map(r)).toEqual([430, 500]); // (4 + 4,5) / 2 = 4,25 → 4,3
    expect(r(m?.annual)).toBe(470); // (4,3 + 5) / 2 = 4,65 → 4,7
    expect(f?.periods.map(r)).toEqual([550, null]); // période sans note : ignorée (règle « à confirmer »)
    expect(r(f?.annual)).toBe(550);
    expect(res.generalByPeriod.map(r)).toEqual([490, 500]); // (4,3 + 5,5) / 2 = 4,9
    expect(r(res.general)).toBe(510); // (4,7 + 5,5) / 2 = 5,1
    expect(res.rejectedGrades).toEqual([]);
    // Les règles encore « à confirmer » sont transmises pour être affichées
    expect(res.unconfirmedRules).toContain("rounding.period.mode");
    expect(res.unconfirmedRules).not.toContain("aggregation.subjectWeighting");
  });
  it("une note hors échelle ou hors pas n'est pas comptée : elle est rendue, sans faire échouer le calcul", () => {
    const { data, year, p1, maths, g } = gradesData();
    const offStep = g(maths, p1.id, 375, { date: "2026-10-01" });
    const outOfScale = g(maths, p1.id, 700, { date: "2026-10-02" });
    const zeroWeight = { ...g(maths, p1.id, 400, { date: "2026-10-03" }), weight: 0 } as never;
    const ghost = g(make.subject({ catalogKey: "histoire" }), p1.id, 400, { date: "2026-10-03" });
    const res = ok(yearAverages({ ...data, grades: [...data.grades, offStep, outOfScale, zeroWeight, ghost] }, year.id, college));
    expect(res.rejectedGrades).toHaveLength(4);
    expect(new Set(res.rejectedGrades.map((x) => x.reason))).toEqual(new Set(["gradeOffStep", "gradeOutOfScale", "invalidWeight", "unknownSubject"]));
    expect(res.subjects[0]?.periods.map(r)).toEqual([430, 500]); // inchangé
  });
  it("notes supprimées et notes d'une autre année : ignorées", () => {
    const { data, year, p1, maths, g } = gradesData();
    const res = ok(yearAverages({ ...data, grades: [...data.grades, deleted(g(maths, p1.id, 100))] }, year.id, college));
    expect(res.subjects[0]?.periods.map(r)).toEqual([430, 500]);
  });
  it("matières affichées : avec notes cette année, ou non archivées ; matière supprimée : absente", () => {
    const { data, year, p1, g } = gradesData();
    const archivedWithGrades = make.subject({ catalogKey: "latin", archivedAt: "2026-09-01T08:00:00.000Z" });
    const archivedEmpty = make.subject({ catalogKey: "grec", archivedAt: "2026-09-01T08:00:00.000Z" });
    const fresh = make.subject({ catalogKey: "chimie" });
    const removed = deleted(make.subject({ catalogKey: "musique" }));
    const res = ok(
      yearAverages(
        { ...data, subjects: [...data.subjects, archivedWithGrades, archivedEmpty, fresh, removed], grades: [...data.grades, g(archivedWithGrades, p1.id, 600)] },
        year.id,
        college,
      ),
    );
    const shown = res.subjects.map((s) => s.subject.id);
    expect(shown).toContain(archivedWithGrades.id);
    expect(shown).toContain(fresh.id);
    expect(shown).not.toContain(archivedEmpty.id);
    expect(shown).not.toContain(removed.id);
    expect(res.subjects.find((s) => s.subject.id === fresh.id)).toMatchObject({ periods: [null, null], annual: null });
  });
  it("matière non comptée par choix de l'élève (exclusion non imposée par le profil) : hors de la générale", () => {
    const { data, year, p1, g } = gradesData();
    const sport = make.subject({ catalogKey: "sport", countsInGeneralAverage: false });
    const res = ok(yearAverages({ ...data, subjects: [...data.subjects, sport], grades: [...data.grades, g(sport, p1.id, 100)] }, year.id, college));
    expect(res.subjects.find((s) => s.subject.id === sport.id)).toMatchObject({ counted: false });
    expect(r(res.subjects.find((s) => s.subject.id === sport.id)?.annual)).toBe(100); // calculée, mais pas comptée
    expect(r(res.general)).toBe(510);
  });
});

describe("yearAverages : autres règles", () => {
  it("École de commerce : coefficients par matière (1 par défaut)", () => {
    const { data, year, maths } = gradesData();
    const weighted = { ...maths, generalAverageWeight: 300 } as Subject;
    const res = ok(yearAverages({ ...data, subjects: [weighted, data.subjects[1] as Subject] }, year.id, commerce));
    // (4,7 × 3 + 5,5 × 1) / 4 = 4,9
    expect(r(res.general)).toBe(490);
    expect(res.unconfirmedRules).toContain("aggregation.subjectWeighting");
  });
  it("règles personnelles (« Autre ») : utilisées, rien « à confirmer »", () => {
    const { data, year } = gradesData();
    const res = ok(yearAverages(data, year.id, { source: "custom", rules: rules() }));
    expect(res).toMatchObject({ rulesSource: "custom", unconfirmedRules: [] });
  });
  it("aucune règle, année inconnue ou supprimée, année sans période", () => {
    const { data, year, oldYear } = gradesData();
    expect(yearAverages(data, year.id, { source: "none" })).toEqual({ status: "noRules" });
    expect(yearAverages(data, uuid(4040), college)).toEqual({ status: "unknownYear" });
    expect(yearAverages({ ...data, years: [deleted(year)] }, year.id, college)).toEqual({ status: "unknownYear" });
    const empty = make.year({ label: "2027-2028", start: "2027-08-23", end: "2028-06-30" });
    expect(yearAverages({ ...data, years: [...data.years, empty] }, empty.id, college)).toEqual({ status: "noPeriods", year: empty });
    expect(ok(yearAverages(data, oldYear.id, college)).subjects[0]?.periods.map(r)).toEqual([100]);
  });
});

describe("subjectAverages", () => {
  it("moyennes d'une matière, ou undefined", () => {
    const { data, year, french } = gradesData();
    expect(r(subjectAverages(data, year.id, french.id, college)?.annual)).toBe(550);
    expect(subjectAverages(data, year.id, uuid(4040), college)).toBeUndefined();
    expect(subjectAverages(data, year.id, french.id, { source: "none" })).toBeUndefined();
  });
});

describe("isCounted : qui décide de compter une matière", () => {
  const subject = (o: Record<string, unknown>) => make.subject(o);
  const official = (status: "verified" | "toConfirm" | "notImposed", excluded: string[]) =>
    ({ generalAverage: { excludedCatalogKeys: excluded }, status: { "generalAverage.excludedCatalogKeys": { status, note: "x" } } }) as unknown as OfficialGradingRules;
  it("sans profil officiel : le choix de l'élève", () => {
    expect(isCounted(subject({ countsInGeneralAverage: false }), undefined)).toBe(false);
    expect(isCounted(subject({}), undefined)).toBe(true);
  });
  it("exclusion VÉRIFIÉE : elle seule décide (le choix de l'élève est ignoré)", () => {
    expect(isCounted(subject({ catalogKey: "sport" }), official("verified", ["sport"]))).toBe(false);
    expect(isCounted(subject({ catalogKey: "maths", countsInGeneralAverage: false }), official("verified", ["sport"]))).toBe(true);
  });
  it("exclusion non vérifiée ou non imposée : choix de l'élève ET exclusions du profil", () => {
    expect(isCounted(subject({ catalogKey: "sport" }), official("toConfirm", ["sport"]))).toBe(false);
    expect(isCounted(subject({ catalogKey: "maths", countsInGeneralAverage: false }), official("notImposed", []))).toBe(false);
    expect(isCounted(subject({ catalogKey: undefined, customName: "Robotique" }), official("notImposed", ["sport"]))).toBe(true);
  });
});
