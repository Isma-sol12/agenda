/* Tests de la planification des suppressions */
import { describe, expect, it } from "vitest";
import { deleted, make, sampleDataset, uuid } from "../../tests/fixtures/domain";
import { planCourseRelinks, planDeletion, type DetachTrace } from "./deletion";
import { checkIntegrity } from "./relations";
import type { Dataset, RecordRef } from "./dataset";
import type { SyncFields } from "./schemas/sync";

/** Applique un plan autorisé (comme le feront les dépôts) pour vérifier qu'il ne casse aucune relation. */
function apply(data: Dataset, target: RecordRef): Dataset {
  const plan = planDeletion(data, target);
  if (plan.kind !== "allowed") throw new Error(plan.kind);
  const next = structuredClone(data);
  for (const ref of plan.softDelete) {
    const list = next[ref.collection] as SyncFields[];
    const record = list.find((r) => r.id === ref.id);
    if (record) record.deletedAt = "2026-12-01T10:00:00.000Z" as never;
  }
  for (const d of plan.detach) {
    const record = (next[d.collection] as unknown as Array<Record<string, unknown>>).find((r) => r.id === d.id);
    if (record) Reflect.deleteProperty(record, d.field);
  }
  return next;
}

describe("planDeletion", () => {
  it("élément inconnu ou déjà supprimé : rien à faire", () => {
    const { data, homework } = sampleDataset();
    expect(planDeletion(data, { collection: "homework", id: uuid(0xbad) })).toEqual({ kind: "notFound" });
    data.homework = [deleted(homework)];
    expect(planDeletion(data, { collection: "homework", id: homework.id })).toEqual({ kind: "notFound" });
  });

  it("une matière utilisée est bloquée, et peut être archivée", () => {
    const { data, maths, course, homework, assessment, grade, oldGrade } = sampleDataset();
    const goal = make.goal({ scope: "subject", subjectId: maths.id, yearId: course.yearId });
    data.goals.push(goal);
    expect(planDeletion(data, { collection: "subjects", id: maths.id })).toEqual({
      kind: "blocked",
      canArchive: true,
      dependants: [
        { collection: "courses", id: course.id },
        { collection: "homework", id: homework.id },
        { collection: "assessments", id: assessment.id },
        { collection: "grades", id: grade.id },
        { collection: "grades", id: oldGrade.id },
        { collection: "goals", id: goal.id },
      ],
    });
  });
  it("une matière sans données peut être supprimée", () => {
    const { data, french } = sampleDataset();
    expect(planDeletion(data, { collection: "subjects", id: french.id })).toEqual({
      kind: "allowed",
      softDelete: [{ collection: "subjects", id: french.id }],
      detach: [],
    });
  });
  it("les données déjà supprimées ne bloquent pas", () => {
    const { data, french } = sampleDataset();
    data.homework.push(deleted(make.homework({ subjectId: french.id })));
    expect(planDeletion(data, { collection: "subjects", id: french.id }).kind).toBe("allowed");
  });

  it("un enseignant cité par une matière ou un cours est bloqué, archivable", () => {
    const { data, teacher, maths, year } = sampleDataset();
    const course = make.course({ yearId: year.id, subjectId: maths.id, teacherId: teacher.id, weekday: 2 });
    data.courses.push(course);
    expect(planDeletion(data, { collection: "teachers", id: teacher.id })).toEqual({
      kind: "blocked",
      canArchive: true,
      dependants: [
        { collection: "subjects", id: maths.id },
        { collection: "courses", id: course.id },
      ],
    });
    const free = make.teacher();
    data.teachers.push(free);
    expect(planDeletion(data, { collection: "teachers", id: free.id }).kind).toBe("allowed");
  });

  it("une année utilisée est bloquée (pas d'archivage), l'année affichée aussi", () => {
    const { data, year, oldYear, oldPeriod, oldGrade } = sampleDataset();
    const blocked = planDeletion(data, { collection: "years", id: year.id });
    expect(blocked.kind === "blocked" && blocked.canArchive).toBe(false);
    expect(planDeletion(data, { collection: "years", id: oldYear.id })).toEqual({
      kind: "blocked",
      canArchive: false,
      dependants: [{ collection: "periods", id: oldPeriod.id }],
    });
    // Année vide mais affichée : bloquée quand même
    const empty = make.year({ start: "2030-08-26", end: "2031-06-27" });
    data.years.push(empty);
    data.settings = make.settings({ currentYearId: empty.id });
    expect(planDeletion(data, { collection: "years", id: empty.id })).toEqual({ kind: "blocked", canArchive: false, dependants: [] });
    data.settings = make.settings();
    expect(planDeletion(data, { collection: "years", id: empty.id }).kind).toBe("allowed");
    expect(oldGrade.periodId).toBe(oldPeriod.id);
  });

  it("une période avec des notes est bloquée, une période vide peut être supprimée", () => {
    const { data, periods, grade } = sampleDataset();
    expect(planDeletion(data, { collection: "periods", id: periods[1].id })).toEqual({
      kind: "blocked",
      canArchive: false,
      dependants: [{ collection: "grades", id: grade.id }],
    });
    expect(planDeletion(data, { collection: "periods", id: periods[2].id }).kind).toBe("allowed");
  });

  it("un cours supprimé emporte ses exceptions et détache les devoirs (gardés)", () => {
    const { data, course, exception, homework } = sampleDataset();
    expect(planDeletion(data, { collection: "courses", id: course.id })).toEqual({
      kind: "allowed",
      softDelete: [
        { collection: "courses", id: course.id },
        { collection: "courseExceptions", id: exception.id },
      ],
      detach: [{ collection: "homework", id: homework.id, field: "courseId" }],
    });
    const after = apply(data, { collection: "courses", id: course.id });
    expect(checkIntegrity(after)).toEqual([]);
    expect(after.homework.find((h) => h.id === homework.id)?.deletedAt).toBeUndefined();
  });

  it("une évaluation supprimée garde sa note (historique), détachée", () => {
    const { data, assessment, grade } = sampleDataset();
    expect(planDeletion(data, { collection: "assessments", id: assessment.id })).toEqual({
      kind: "allowed",
      softDelete: [{ collection: "assessments", id: assessment.id }],
      detach: [{ collection: "grades", id: grade.id, field: "assessmentId" }],
    });
    const after = apply(data, { collection: "assessments", id: assessment.id });
    expect(checkIntegrity(after)).toEqual([]);
    const kept = after.grades.find((g) => g.id === grade.id);
    expect(kept?.value).toBe(grade.value);
    expect(kept?.deletedAt).toBeUndefined();
    expect(kept?.assessmentId).toBeUndefined();
  });

  it.each(["homework", "grades", "goals", "holidays", "courseExceptions", "lessonSlotSets"] as const)(
    "%s : suppression simple, sans effet sur le reste",
    (collection) => {
      const { data } = sampleDataset();
      const target = { collection, id: (data[collection][0] as SyncFields).id };
      expect(planDeletion(data, target)).toEqual({ kind: "allowed", softDelete: [target], detach: [] });
      expect(checkIntegrity(apply(data, target))).toEqual([]);
    },
  );

  it("la fonction est pure : le jeu de données n'est pas modifié", () => {
    const { data, course } = sampleDataset();
    const before = structuredClone(data);
    planDeletion(data, { collection: "courses", id: course.id });
    expect(data).toEqual(before);
  });
});

describe("planCourseRelinks (« Annuler » la suppression d'un cours, D14)", () => {
  const AT = "2026-12-01T10:00:00.000Z";
  /** Appareil qui SUPPRIME le cours ; le cours avait été modifié avant par un AUTRE appareil. */
  const DELETER = "appareil-qui-supprime";
  const EDITOR = "appareil-qui-avait-modifie-le-cours";

  /** État juste après la suppression du cours, tel que l'écrit le dépôt : même date, même appareil. */
  function afterDeletion() {
    const s = sampleDataset();
    const deletedCourse = { ...s.course, rev: s.course.rev + 1, updatedAt: AT, deletedAt: AT, updatedBy: DELETER } as typeof s.course;
    const homework = { ...s.homework, rev: s.homework.rev + 1, updatedAt: AT, updatedBy: DELETER } as typeof s.homework;
    Reflect.deleteProperty(homework, "courseId");
    const data: Dataset = { ...s.data, courses: [deletedCourse], homework: [homework] };
    const trace: DetachTrace = { collection: "homework", recordId: homework.id, field: "courseId", at: AT };
    return { s, data, deletedCourse, homework, trace };
  }

  it("devoir resté tel que la suppression l'a laissé : relié (cours modifié AVANT par un autre appareil : sans effet)", () => {
    const { data, deletedCourse, homework, trace } = afterDeletion();
    expect(planCourseRelinks(data, deletedCourse, [trace])).toEqual({ relink: [homework.id], skipped: [] });
  });

  it("suppression non attestée : cours non supprimé, modifié après sa suppression, ou trace d'une autre suppression", () => {
    const { data, deletedCourse, homework, trace } = afterDeletion();
    const live = { ...deletedCourse } as typeof deletedCourse;
    Reflect.deleteProperty(live, "deletedAt");
    const reasons = (course: typeof deletedCourse, t = trace) => planCourseRelinks(data, course, [t]).skipped.map((x) => x.reason);
    expect(reasons(live)).toEqual(["unverified"]);
    // Révision du cours postérieure à la suppression : son updatedBy ne désigne plus l'appareil qui l'a supprimé
    expect(reasons({ ...deletedCourse, updatedAt: "2026-12-01T10:00:00.001Z" as never, updatedBy: EDITOR as never })).toEqual(["unverified"]);
    expect(reasons(deletedCourse, { ...trace, at: "2026-11-30T09:00:00.000Z" })).toEqual(["unverified"]);
    expect(planCourseRelinks(data, live, [trace]).relink).not.toContain(homework.id);
  });

  it("autre appareil : même date que la suppression mais écrit ailleurs (future synchronisation) : jamais relié", () => {
    const { data, deletedCourse, homework, trace } = afterDeletion();
    // Le devoir porte l'appareil qui avait modifié le cours AVANT la suppression : ce n'est pas la suppression
    const elsewhere = { ...data, homework: [{ ...homework, updatedBy: EDITOR } as typeof homework] };
    expect(planCourseRelinks(elsewhere, deletedCourse, [trace]).skipped).toEqual([{ id: homework.id, reason: "otherDevice" }]);
  });

  it("jamais relié : absent, supprimé, modifié depuis, déjà relié, matière supprimée, archivée ou différente", () => {
    const { s, data, deletedCourse, homework, trace } = afterDeletion();
    const plan = (patch: Partial<Dataset>, h: Record<string, unknown> = {}) =>
      planCourseRelinks({ ...data, ...patch, homework: patch.homework ?? [{ ...homework, ...h } as never] }, deletedCourse, [trace]);
    expect(plan({ homework: [] }).skipped).toEqual([{ id: homework.id, reason: "missing" }]);
    expect(plan({}, { deletedAt: "2026-12-02T08:00:00.000Z" }).skipped[0]?.reason).toBe("deleted");
    // Toute écriture change la date de modification : texte, « fait », matière…
    expect(plan({}, { updatedAt: "2026-12-01T10:00:00.001Z", doneAt: "2026-12-01T10:00:00.001Z" }).skipped[0]?.reason).toBe("modified");
    expect(plan({}, { courseId: uuid(77) }).skipped[0]?.reason).toBe("linked");
    expect(plan({ subjects: data.subjects.filter((x) => x.id !== homework.subjectId) }).skipped[0]?.reason).toBe("subjectGone");
    expect(plan({ subjects: data.subjects.map((x) => (x.id === homework.subjectId ? deleted(x) : x)) }).skipped[0]?.reason).toBe("subjectGone");
    expect(plan({ subjects: data.subjects.map((x) => (x.id === homework.subjectId ? { ...x, archivedAt: AT as never } : x)) }).skipped[0]?.reason).toBe("subjectArchived");
    expect(planCourseRelinks(data, { ...deletedCourse, subjectId: s.french.id }, [trace]).skipped[0]?.reason).toBe("subjectMismatch");
  });

  it("traces d'un autre champ ou d'une autre collection ignorées ; un devoir cité deux fois n'est traité qu'une fois", () => {
    const { s, data, deletedCourse, homework, trace } = afterDeletion();
    const others: DetachTrace[] = [
      { collection: "grades", recordId: s.grade.id, field: "assessmentId", at: AT },
      { collection: "homework", recordId: homework.id, field: "subjectId", at: AT },
      { collection: "homework", recordId: homework.id, at: AT },
    ];
    expect(planCourseRelinks(data, deletedCourse, [...others, trace, trace])).toEqual({ relink: [homework.id], skipped: [] });
    expect(planCourseRelinks(data, deletedCourse, [])).toEqual({ relink: [], skipped: [] });
  });

  it("le résultat appliqué (cours restauré, lien rétabli) respecte toutes les relations", () => {
    const { s, data, deletedCourse, homework, trace } = afterDeletion();
    const ids = planCourseRelinks(data, deletedCourse, [trace]).relink;
    const relinked = { ...data, courses: [s.course], homework: data.homework.map((h) => (ids.includes(h.id) ? { ...h, courseId: s.course.id } : h)) };
    expect(checkIntegrity(relinked)).toEqual([]);
    expect(relinked.homework[0]).toMatchObject({ id: homework.id, courseId: s.course.id });
  });
});
