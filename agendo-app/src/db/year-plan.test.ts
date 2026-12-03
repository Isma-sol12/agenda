/* YearsRepository.savePlan : année et périodes enregistrées tout ou rien, notes jamais perdues */
import { describe, expect, it, vi } from "vitest";
import { draftOf, openReady, seed, testEnv } from "../../tests/fixtures/db";
import { make } from "../../tests/fixtures/domain";
import { emptyDataset } from "../domain/dataset";
import type { Id, LocalDate } from "../domain/schemas/common";
import { RepositoryError } from "./errors";

/** Élément attendu d'une liste (échoue clairement s'il manque). */
function at<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) throw new Error(`élément ${String(index)} absent`);
  return value;
}

const d = (s: string) => s as LocalDate;
const PLAN = {
  label: "2026-2027",
  start: d("2026-08-24"),
  end: d("2027-06-25"),
  periods: [
    { start: d("2026-08-24"), end: d("2027-01-29") },
    { start: d("2027-02-01"), end: d("2027-06-25") },
  ],
};

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
    return "ok";
  } catch (e) {
    return e instanceof RepositoryError ? e.code : "autre";
  }
}

describe("savePlan : création", () => {
  it("année et périodes numérotées dans l'ordre, poids 1 par défaut ; une seule notification", async () => {
    const app = await openReady(testEnv());
    const listener = vi.fn();
    app.subscribe(listener);
    const { year, periods, removed } = await app.repositories.years.savePlan({ ...PLAN, periods: [{ ...at(PLAN.periods, 0), label: "Automne" }, at(PLAN.periods, 1)] });
    expect(year).toMatchObject({ label: "2026-2027", rev: 1 });
    expect(periods.map((p) => [p.order, p.label, p.weight, p.yearId])).toEqual([
      [1, "Automne", 100, year.id],
      [2, undefined, 100, year.id],
    ]);
    expect(removed).toEqual([]);
    expect(await app.repositories.periods.listByYear(year.id)).toHaveLength(2);
    expect(listener).toHaveBeenCalledTimes(1);
  });
  it("refus sans rien écrire : aucune période, dates inversées, période hors de l'année, périodes superposées, champs de suivi", async () => {
    const app = await openReady(testEnv());
    expect(await codeOf(app.repositories.years.savePlan({ ...PLAN, periods: [] }))).toBe("validation");
    expect(await codeOf(app.repositories.years.savePlan({ ...PLAN, periods: [{ start: d("2026-09-10"), end: d("2026-09-01") }] }))).toBe("validation");
    expect(await codeOf(app.repositories.years.savePlan({ ...PLAN, periods: [{ start: d("2026-08-01"), end: d("2026-12-01") }] }))).toBe("integrity");
    expect(
      await codeOf(app.repositories.years.savePlan({ ...PLAN, periods: [{ start: d("2026-08-24"), end: d("2027-02-10") }, at(PLAN.periods, 1)] })),
    ).toBe("integrity");
    expect(await codeOf(app.repositories.years.savePlan({ ...PLAN, rev: 3 } as never))).toBe("validation");
    expect(await app.repositories.years.list()).toEqual([]);
    expect(await app.repositories.periods.list()).toEqual([]);
  });
});

describe("savePlan : modification sans perte", () => {
  async function withGrades() {
    const app = await openReady(testEnv());
    const { year, periods } = await app.repositories.years.savePlan(PLAN);
    const subject = await app.repositories.subjects.create(draftOf(make.subject()));
    const grade = await app.repositories.grades.create(draftOf(make.grade({ subjectId: subject.id, periodId: at(periods, 0).id, date: "2026-10-02" })));
    return { app, year, periods, grade };
  }

  it("décaler toutes les dates d'un coup (états intermédiaires jamais contrôlés) : mêmes identifiants, notes gardées", async () => {
    const { app, year, periods, grade } = await withGrades();
    const result = await app.repositories.years.savePlan({
      id: year.id,
      label: "2026-27",
      start: d("2026-08-17"),
      end: d("2027-06-30"),
      periods: [
        { id: at(periods, 0).id, start: d("2026-08-17"), end: d("2027-02-05") },
        { id: at(periods, 1).id, start: d("2027-02-06"), end: d("2027-06-30") },
      ],
    });
    expect(result.year).toMatchObject({ id: year.id, label: "2026-27", rev: 2 });
    expect(result.periods.map((p) => p.id)).toEqual(periods.map((p) => p.id));
    expect(await app.repositories.grades.get(grade.id)).toMatchObject({ periodId: at(periods, 0).id });
  });
  it("passer de 2 à 3 périodes, puis retirer une période sans note (journalisé, restaurable)", async () => {
    const { app, year, periods } = await withGrades();
    const three = await app.repositories.years.savePlan({
      id: year.id,
      ...PLAN,
      periods: [
        { id: at(periods, 0).id, start: d("2026-08-24"), end: d("2026-11-27") },
        { id: at(periods, 1).id, start: d("2026-11-30"), end: d("2027-03-12") },
        { start: d("2027-03-15"), end: d("2027-06-25") },
      ],
    });
    expect(three.periods.map((p) => p.order)).toEqual([1, 2, 3]);
    const back = await app.repositories.years.savePlan({
      id: year.id,
      ...PLAN,
      periods: [
        { id: at(periods, 0).id, start: d("2026-08-24"), end: d("2027-01-29") },
        { id: at(three.periods, 2).id, start: d("2027-02-01"), end: d("2027-06-25") },
      ],
    });
    expect(back.removed).toEqual([at(periods, 1).id]);
    expect(back.periods.map((p) => [p.id, p.order])).toEqual([
      [at(periods, 0).id, 1],
      [at(three.periods, 2).id, 2],
    ]);
    expect(await app.repositories.periods.getIncludingDeleted(at(periods, 1).id)).toMatchObject({ deletedAt: expect.any(String) });
    expect((await app.ctx.db.deletionLog.toArray()).filter((e) => e.recordId === at(periods, 1).id && e.kind === "softDelete")).toHaveLength(1);
  });
  it("retirer une période qui a des notes : refusé (inUse), rien n'est modifié", async () => {
    const { app, year, periods } = await withGrades();
    const promise = app.repositories.years.savePlan({ id: year.id, ...PLAN, label: "changé", periods: [{ id: at(periods, 1).id, start: d("2026-08-24"), end: d("2027-06-25") }] });
    await expect(promise).rejects.toMatchObject({ code: "inUse", details: [at(periods, 0).id] });
    expect(await app.repositories.years.get(year.id)).toMatchObject({ label: "2026-2027", rev: 1 });
    expect(await app.repositories.periods.listByYear(year.id)).toHaveLength(2);
  });
  it("sans changement : rien n'est réécrit ; libellé effacé ; poids gardé ou fourni", async () => {
    const app = await openReady(testEnv());
    const first = await app.repositories.years.savePlan({ ...PLAN, periods: [{ ...at(PLAN.periods, 0), label: "A", weight: 200 }, at(PLAN.periods, 1)] });
    const ids = first.periods.map((p) => p.id);
    const same = await app.repositories.years.savePlan({ id: first.year.id, ...PLAN, periods: [{ id: ids[0], ...at(PLAN.periods, 0), label: "A" }, { id: ids[1], ...at(PLAN.periods, 1) }] });
    expect(same.year.rev).toBe(1);
    expect(same.periods.map((p) => [p.rev, p.weight])).toEqual([
      [1, 200],
      [1, 100],
    ]);
    const cleared = await app.repositories.years.savePlan({ id: first.year.id, ...PLAN, periods: [{ id: ids[0], ...at(PLAN.periods, 0) }, { id: ids[1], ...at(PLAN.periods, 1), weight: 150 }] });
    expect(cleared.periods.map((p) => [p.label, p.weight, p.rev])).toEqual([
      [undefined, 200, 2],
      [undefined, 150, 2],
    ]);
  });
  it("période d'une autre année, année inconnue : refusé", async () => {
    const app = await openReady(testEnv());
    const other = make.year({ label: "2025-2026", start: "2025-08-25", end: "2026-06-26" });
    const otherPeriod = make.period({ yearId: other.id, start: "2025-08-25", end: "2026-06-26" });
    await seed(app.ctx.db, { ...emptyDataset(), years: [other], periods: [otherPeriod] });
    const mine = await app.repositories.years.savePlan(PLAN);
    expect(await codeOf(app.repositories.years.savePlan({ id: mine.year.id, ...PLAN, periods: [{ id: otherPeriod.id, ...at(PLAN.periods, 0) }] }))).toBe("notFound");
    expect(await codeOf(app.repositories.years.savePlan({ id: "00000000-0000-4000-8000-00000000abcd" as Id, ...PLAN }))).toBe("notFound");
  });
});
