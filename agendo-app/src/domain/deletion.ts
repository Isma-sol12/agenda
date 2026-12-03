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
   ========================================================= */
import type { CollectionName, CollectionTypes, Dataset, RecordRef } from "./dataset";
import type { Id } from "./schemas/common";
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
