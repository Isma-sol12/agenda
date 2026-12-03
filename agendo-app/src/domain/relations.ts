/* =========================================================
   Vérification des relations entre les données

   Chaque enregistrement a déjà été validé seul (schémas Zod). Ici on
   vérifie ce qu'un schéma seul ne peut pas voir :
   - identifiants uniques dans tout le jeu de données ;
   - aucune référence vers un élément inexistant ;
   - aucune donnée active qui pointe vers un élément supprimé ;
   - cohérences entre collections (même matière, périodes dans leur
     année et sans chevauchement, une seule note par évaluation…).

   Les données supprimées (deletedAt) ne sont pas contrôlées : elles
   sont gardées pour l'historique et la synchronisation, telles quelles.
   Une référence vers un élément ARCHIVÉ reste valide (historique).
   ========================================================= */
import { COLLECTION_NAMES, type CollectionName, type CollectionTypes, type Dataset } from "./dataset";
import { dateRangesOverlap, isoWeekday } from "./dates";
import { isLive, type SyncFields } from "./schemas/sync";
import type { Id } from "./schemas/common";

export type IntegrityCode =
  | "duplicateId" // même identifiant utilisé deux fois
  | "missingReference" // référence vers un élément qui n'existe pas
  | "deletedReference" // donnée active qui pointe vers un élément supprimé
  | "subjectMismatch" // devoir ou note rattaché à un cours / une évaluation d'une autre matière
  | "yearsOverlap" // deux années scolaires se chevauchent
  | "periodOutsideYear" // période qui déborde de son année
  | "periodsOverlap" // deux périodes de la même année se chevauchent
  | "duplicatePeriodOrder" // deux périodes de la même année ont le même numéro
  | "periodOrderMismatch" // l'ordre des numéros ne suit pas l'ordre des dates
  | "multipleGradesForAssessment" // plus d'une note active pour une évaluation
  | "duplicateCourseException" // deux exceptions pour le même cours le même jour
  | "exceptionWrongWeekday" // exception à une date où le cours n'a pas lieu
  | "exceptionOutsideValidity" // exception hors de la période de validité du cours
  | "exceptionNewDateOutsideYear" // cours déplacé vers une date hors de son année scolaire
  | "duplicateGoal"; // deux objectifs actifs pour la même cible et la même année

export interface IntegrityIssue {
  code: IntegrityCode;
  collection: CollectionName | "settings";
  /** Enregistrement concerné (« settings » pour les réglages). */
  id: string;
  /** Champ en cause, s'il y en a un. */
  field?: string;
  /** Autre enregistrement en cause (cible de la référence, doublon…). */
  relatedId?: string;
}

type Index = { [K in CollectionName]: Map<Id, CollectionTypes[K]> };

function buildIndex(data: Dataset): Index {
  const index = {} as Index;
  for (const name of COLLECTION_NAMES) {
    index[name] = new Map((data[name] as SyncFields[]).map((r) => [r.id, r])) as never;
  }
  return index;
}

/**
 * Vérifie toutes les relations du jeu de données.
 * Retourne la liste des problèmes (vide si tout est cohérent), dans un ordre stable.
 */
export function checkIntegrity(data: Dataset): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const index = buildIndex(data);

  /* --- Identifiants uniques dans tout le jeu de données --- */
  const seen = new Set<Id>();
  for (const name of COLLECTION_NAMES) {
    for (const record of data[name] as SyncFields[]) {
      if (seen.has(record.id)) issues.push({ code: "duplicateId", collection: name, id: record.id });
      seen.add(record.id);
    }
  }

  /** Contrôle d'une référence depuis un enregistrement actif. */
  function ref(from: CollectionName | "settings", id: string, field: string, target: CollectionName, targetId: Id | undefined) {
    if (targetId === undefined) return undefined;
    const found = index[target].get(targetId) as SyncFields | undefined;
    if (found === undefined) {
      issues.push({ code: "missingReference", collection: from, id, field, relatedId: targetId });
    } else if (!isLive(found)) {
      issues.push({ code: "deletedReference", collection: from, id, field, relatedId: targetId });
    }
    return found;
  }

  const live = <K extends CollectionName>(name: K) => (data[name] as Array<CollectionTypes[K]>).filter(isLive);

  /* --- Références simples --- */
  for (const s of live("subjects")) ref("subjects", s.id, "teacherId", "teachers", s.teacherId);
  for (const p of live("periods")) ref("periods", p.id, "yearId", "years", p.yearId);
  for (const c of live("courses")) {
    ref("courses", c.id, "yearId", "years", c.yearId);
    ref("courses", c.id, "subjectId", "subjects", c.subjectId);
    ref("courses", c.id, "teacherId", "teachers", c.teacherId);
  }
  for (const a of live("assessments")) ref("assessments", a.id, "subjectId", "subjects", a.subjectId);
  for (const g of live("goals")) {
    ref("goals", g.id, "yearId", "years", g.yearId);
    ref("goals", g.id, "subjectId", "subjects", g.subjectId);
  }
  if (data.settings !== undefined) ref("settings", "settings", "currentYearId", "years", data.settings.currentYearId);

  /* --- Devoirs : le cours d'origine doit être de la même matière --- */
  for (const h of live("homework")) {
    ref("homework", h.id, "subjectId", "subjects", h.subjectId);
    const course = ref("homework", h.id, "courseId", "courses", h.courseId) as CollectionTypes["courses"] | undefined;
    if (course !== undefined && course.subjectId !== h.subjectId) {
      issues.push({ code: "subjectMismatch", collection: "homework", id: h.id, field: "courseId", relatedId: course.id });
    }
  }

  /* --- Notes : même matière que l'évaluation, une seule note active par évaluation --- */
  const gradeByAssessment = new Map<Id, Id>();
  for (const g of live("grades")) {
    ref("grades", g.id, "subjectId", "subjects", g.subjectId);
    ref("grades", g.id, "periodId", "periods", g.periodId);
    const assessment = ref("grades", g.id, "assessmentId", "assessments", g.assessmentId) as
      | CollectionTypes["assessments"]
      | undefined;
    if (assessment === undefined) continue;
    if (assessment.subjectId !== g.subjectId) {
      issues.push({ code: "subjectMismatch", collection: "grades", id: g.id, field: "assessmentId", relatedId: assessment.id });
    }
    const first = gradeByAssessment.get(assessment.id);
    if (first !== undefined) {
      issues.push({ code: "multipleGradesForAssessment", collection: "grades", id: g.id, field: "assessmentId", relatedId: first });
    } else {
      gradeByAssessment.set(assessment.id, g.id);
    }
  }

  /* --- Exceptions de cours --- */
  const exceptionKeys = new Map<string, Id>();
  for (const e of live("courseExceptions")) {
    const course = ref("courseExceptions", e.id, "courseId", "courses", e.courseId) as CollectionTypes["courses"] | undefined;
    const key = `${e.courseId}|${e.date}`;
    const first = exceptionKeys.get(key);
    if (first !== undefined) {
      issues.push({ code: "duplicateCourseException", collection: "courseExceptions", id: e.id, relatedId: first });
    } else {
      exceptionKeys.set(key, e.id);
    }
    if (course === undefined) continue;
    if (isoWeekday(e.date) !== course.weekday) {
      issues.push({ code: "exceptionWrongWeekday", collection: "courseExceptions", id: e.id, field: "date", relatedId: course.id });
    }
    if ((course.validFrom !== undefined && e.date < course.validFrom) || (course.validTo !== undefined && e.date > course.validTo)) {
      issues.push({ code: "exceptionOutsideValidity", collection: "courseExceptions", id: e.id, field: "date", relatedId: course.id });
    }
    const year = index.years.get(course.yearId);
    if (e.newDate !== undefined && year !== undefined && (e.newDate < year.start || e.newDate > year.end)) {
      issues.push({ code: "exceptionNewDateOutsideYear", collection: "courseExceptions", id: e.id, field: "newDate", relatedId: year.id });
    }
  }

  /* --- Années : pas de chevauchement --- */
  const years = live("years");
  years.forEach((a, i) => {
    for (const b of years.slice(i + 1)) {
      if (dateRangesOverlap(a, b)) issues.push({ code: "yearsOverlap", collection: "years", id: b.id, relatedId: a.id });
    }
  });

  /* --- Périodes : dans leur année, sans chevauchement, numéros uniques et dans l'ordre des dates --- */
  const periodsByYear = new Map<Id, Array<CollectionTypes["periods"]>>();
  for (const p of live("periods")) {
    const year = index.years.get(p.yearId);
    if (year !== undefined && (p.start < year.start || p.end > year.end)) {
      issues.push({ code: "periodOutsideYear", collection: "periods", id: p.id, relatedId: year.id });
    }
    periodsByYear.set(p.yearId, [...(periodsByYear.get(p.yearId) ?? []), p]);
  }
  for (const periods of periodsByYear.values()) {
    periods.forEach((a, i) => {
      for (const b of periods.slice(i + 1)) {
        if (dateRangesOverlap(a, b)) issues.push({ code: "periodsOverlap", collection: "periods", id: b.id, relatedId: a.id });
        if (a.order === b.order) {
          issues.push({ code: "duplicatePeriodOrder", collection: "periods", id: b.id, field: "order", relatedId: a.id });
        } else if (a.order < b.order !== a.start < b.start) {
          issues.push({ code: "periodOrderMismatch", collection: "periods", id: b.id, field: "order", relatedId: a.id });
        }
      }
    });
  }

  /* --- Objectifs : un seul par cible et par année --- */
  const goalKeys = new Map<string, Id>();
  for (const g of live("goals")) {
    const key = `${g.yearId}|${g.scope}|${g.subjectId ?? ""}`;
    const first = goalKeys.get(key);
    if (first !== undefined) issues.push({ code: "duplicateGoal", collection: "goals", id: g.id, relatedId: first });
    else goalKeys.set(key, g.id);
  }

  return issues;
}
