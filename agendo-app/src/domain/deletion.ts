/* =========================================================
   Planification des suppressions

   Décide, sans rien modifier, ce qu'implique la suppression d'un
   enregistrement. Les dépôts (étape 2.5) appliquent ensuite le plan
   dans une seule transaction.

   Principes :
   - une suppression est toujours DOUCE (deletedAt) : l'historique et
     la future synchronisation restent possibles ;
   - un élément « parent » encore utilisé (matière, enseignant, année,
     période) n'est jamais supprimé : la suppression est bloquée et
     l'interface propose d'ARCHIVER (matière, enseignant) ;
   - un cours supprimé emporte ses exceptions ; les devoirs qui le
     citaient sont gardés et simplement détachés du cours ;
   - une évaluation supprimée laisse sa note : la note est gardée
     (c'est de l'historique) et détachée de l'évaluation.
   - « Annuler » la suppression d'un cours rétablit les liens retirés,
     avec prudence (planCourseRelinks, étape 3.4.4) : seulement pour un
     devoir resté EXACTEMENT tel que la suppression l'a laissé.
   ========================================================= */
import type { CollectionName, CollectionTypes, Dataset, RecordRef } from "./dataset";
import type { Id } from "./schemas/common";
import type { Course } from "./schemas/course";
import { isLive, type SyncFields } from "./schemas/sync";

/** Champ à vider sur un enregistrement conservé. */
export interface Detachment extends RecordRef {
  field: "courseId" | "assessmentId";
}

export type DeletionPlan =
  /** L'enregistrement n'existe pas ou est déjà supprimé : rien à faire. */
  | { kind: "notFound" }
  /** Suppression refusée : des données actives l'utilisent encore (archiver à la place si possible). */
  | { kind: "blocked"; canArchive: boolean; dependants: RecordRef[] }
  /** Suppression possible : enregistrements à supprimer (la cible en premier) et champs à vider. */
  | { kind: "allowed"; softDelete: RecordRef[]; detach: Detachment[] };

function liveRecords<K extends CollectionName>(data: Dataset, name: K): Array<CollectionTypes[K]> {
  return (data[name] as Array<CollectionTypes[K]>).filter(isLive);
}

function refs<K extends CollectionName>(name: K, records: Array<CollectionTypes[K]>): RecordRef[] {
  return records.map((r) => ({ collection: name, id: (r as SyncFields).id }));
}

/** Données actives qui empêchent de supprimer un « parent ». */
function blockingDependants(data: Dataset, target: RecordRef): RecordRef[] {
  const id = target.id;
  switch (target.collection) {
    case "teachers":
      return [
        ...refs("subjects", liveRecords(data, "subjects").filter((s) => s.teacherId === id)),
        ...refs("courses", liveRecords(data, "courses").filter((c) => c.teacherId === id)),
      ];
    case "subjects":
      return [
        ...refs("courses", liveRecords(data, "courses").filter((c) => c.subjectId === id)),
        ...refs("homework", liveRecords(data, "homework").filter((h) => h.subjectId === id)),
        ...refs("assessments", liveRecords(data, "assessments").filter((a) => a.subjectId === id)),
        ...refs("grades", liveRecords(data, "grades").filter((g) => g.subjectId === id)),
        ...refs("goals", liveRecords(data, "goals").filter((g) => g.subjectId === id)),
      ];
    case "years":
      return [
        ...refs("periods", liveRecords(data, "periods").filter((p) => p.yearId === id)),
        ...refs("courses", liveRecords(data, "courses").filter((c) => c.yearId === id)),
        ...refs("goals", liveRecords(data, "goals").filter((g) => g.yearId === id)),
      ];
    case "periods":
      return refs("grades", liveRecords(data, "grades").filter((g) => g.periodId === id));
    default:
      return [];
  }
}

/**
 * Prépare la suppression d'un enregistrement.
 * Fonction pure : le jeu de données n'est pas modifié.
 */
export function planDeletion(data: Dataset, target: RecordRef): DeletionPlan {
  const record = (data[target.collection] as SyncFields[]).find((r) => r.id === target.id);
  if (record === undefined || !isLive(record)) return { kind: "notFound" };

  const dependants = blockingDependants(data, target);
  // L'année affichée ne peut pas être supprimée
  if (target.collection === "years" && data.settings?.currentYearId === target.id) {
    return { kind: "blocked", canArchive: false, dependants };
  }
  if (dependants.length > 0) {
    return { kind: "blocked", canArchive: target.collection === "subjects" || target.collection === "teachers", dependants };
  }

  const id: Id = target.id;
  const softDelete: RecordRef[] = [target];
  const detach: Detachment[] = [];
  if (target.collection === "courses") {
    softDelete.push(...refs("courseExceptions", liveRecords(data, "courseExceptions").filter((e) => e.courseId === id)));
    for (const h of liveRecords(data, "homework").filter((h) => h.courseId === id)) {
      detach.push({ collection: "homework", id: h.id, field: "courseId" });
    }
  }
  if (target.collection === "assessments") {
    for (const g of liveRecords(data, "grades").filter((g) => g.assessmentId === id)) {
      detach.push({ collection: "grades", id: g.id, field: "assessmentId" });
    }
  }
  return { kind: "allowed", softDelete, detach };
}

/* ---------- Rétablir les liens d'un cours dont on annule la suppression ---------- */

/**
 * Trace d'un lien retiré, telle que la suppression l'a inscrite au journal
 * (entrée « detach ») : l'enregistrement concerné, le champ vidé et la date
 * de l'écriture. L'ancienne valeur du champ est l'identifiant de la racine
 * de la suppression (le cours) : la cascade ne vide que les champs qui la
 * citent.
 */
export interface DetachTrace {
  collection: string;
  recordId: string;
  field?: string | undefined;
  at: string;
}

/** Raison pour laquelle un devoir ne retrouve PAS son lien. */
export type RelinkSkip = "unverified" | "missing" | "deleted" | "modified" | "otherDevice" | "linked" | "subjectGone" | "subjectArchived" | "subjectMismatch";

export interface RelinkPlan {
  /** Devoirs qui retrouvent leur lien vers le cours. */
  relink: Id[];
  /** Devoirs laissés tels quels, avec la raison. */
  skipped: Array<{ id: Id; reason: RelinkSkip }>;
}

/**
 * Décide, sans rien modifier, quels devoirs retrouvent leur lien quand la
 * suppression d'un cours est annulée. `deletedCourse` : le cours TEL QU'IL
 * EST SUPPRIMÉ (avant sa restauration).
 *
 * 1. La suppression doit être attestée : la dernière révision du cours est
 *    la suppression elle-même (deletedAt = updatedAt = date de la trace).
 *    Son `updatedBy` est alors l'appareil qui a SUPPRIMÉ le cours (et non
 *    celui qui l'avait modifié avant). Sinon, aucun lien (« unverified »).
 * 2. Un devoir n'est relié que s'il est resté exactement dans l'état laissé
 *    par la suppression :
 *    - il existe et n'est pas supprimé ;
 *    - sa date de modification est TOUJOURS celle de la suppression : sur
 *      un appareil, chaque écriture prend une date strictement croissante
 *      (db/context.ts, nextStamp), même dans la même milliseconde ou si
 *      l'horloge recule ;
 *    - sa dernière écriture vient de l'appareil qui a supprimé le cours :
 *      contrôle indépendant de l'heure (une écriture venue d'un autre
 *      appareil avec la même date n'est jamais prise pour la suppression) ;
 *    - il n'a pas de lien entre-temps ;
 *    - sa matière existe, n'est pas archivée et est celle du cours.
 * Les traces qui ne concernent pas le champ `courseId` d'un devoir sont
 * ignorées.
 */
export function planCourseRelinks(data: Dataset, deletedCourse: Course, traces: readonly DetachTrace[]): RelinkPlan {
  const plan: RelinkPlan = { relink: [], skipped: [] };
  const seen = new Set<string>();
  const deletion = deletedCourse.deletedAt;
  // La dernière révision du cours est-elle bien sa suppression ?
  const attested = deletion !== undefined && deletedCourse.updatedAt === deletion;
  for (const trace of traces) {
    if (trace.collection !== "homework" || trace.field !== "courseId" || seen.has(trace.recordId)) continue;
    seen.add(trace.recordId);
    const id = trace.recordId as Id;
    const skip = (reason: RelinkSkip) => plan.skipped.push({ id, reason });
    const homework = data.homework.find((h) => h.id === id);
    if (!attested || trace.at !== deletion) skip("unverified");
    else if (homework === undefined) skip("missing");
    else if (!isLive(homework)) skip("deleted");
    else if (homework.updatedAt !== trace.at) skip("modified");
    else if (homework.updatedBy !== deletedCourse.updatedBy) skip("otherDevice");
    else if (homework.courseId !== undefined) skip("linked");
    else {
      const subject = data.subjects.find((s) => s.id === homework.subjectId);
      if (subject === undefined || !isLive(subject)) skip("subjectGone");
      else if (subject.archivedAt !== undefined) skip("subjectArchived");
      else if (homework.subjectId !== deletedCourse.subjectId) skip("subjectMismatch");
      else plan.relink.push(id);
    }
  }
  return plan;
}
