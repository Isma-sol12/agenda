/* =========================================================
   Erreurs du stockage local

   Toutes les erreurs remontées par les dépôts ont un code stable, que
   l'interface traduira en message clair. Les erreurs techniques de
   IndexedDB (quota plein, base fermée…) sont converties ici.
   ========================================================= */

export type RepositoryErrorCode =
  | "validation" // l'objet ne respecte pas son schéma : rien n'est écrit
  | "integrity" // l'écriture créerait une incohérence (référence cassée, doublon…)
  | "notFound" // enregistrement inexistant
  | "deleted" // enregistrement supprimé : le restaurer avant de le modifier
  | "notDeleted" // restauration demandée pour un enregistrement actif
  | "conflict" // modifié entre-temps (révision attendue différente)
  | "inUse" // suppression refusée : des données actives en dépendent (ex. une période qui a des notes)
  | "retention" // nettoyage définitif demandé trop tôt
  | "incompatible" // copie de sécurité d'une ancienne structure de la base
  | "storageFull" // quota de stockage atteint
  | "storageError"; // autre erreur de la base

export class RepositoryError extends Error {
  override readonly name = "RepositoryError";
  constructor(
    readonly code: RepositoryErrorCode,
    message: string,
    /** Détails structurés (problèmes Zod, problèmes d'intégrité…). */
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** Message lisible de n'importe quelle valeur levée (Error, DOMException, texte…). */
export function messageOf(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : String(error);
}

/** Nom d'une erreur, y compris une erreur Dexie qui en enveloppe une autre. */
function errorNames(error: unknown): string[] {
  const names: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth++) {
    const { name, inner } = current as { name?: unknown; inner?: unknown };
    if (typeof name === "string") names.push(name);
    current = inner;
  }
  return names;
}

/** Convertit toute erreur levée pendant une écriture en RepositoryError. */
export function toRepositoryError(error: unknown): RepositoryError {
  if (error instanceof RepositoryError) return error;
  const message = messageOf(error);
  if (errorNames(error).includes("QuotaExceededError")) {
    return new RepositoryError("storageFull", "Espace de stockage plein : rien n'a été écrit.", message);
  }
  return new RepositoryError("storageError", "Erreur de la base locale : rien n'a été écrit.", message);
}
