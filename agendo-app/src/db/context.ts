/* =========================================================
   Contexte d'écriture partagé par les dépôts

   - write() : TOUTE écriture passe par une transaction unique sur toutes
     les tables. Si une étape échoue, rien n'est écrit. Les appels
     imbriqués rejoignent la transaction en cours (opérations groupées).
   - nextStamp() : horloge MONOTONE. Chaque opération reçoit un horodatage
     strictement supérieur au précédent, même si l'horloge de l'appareil
     recule ou si deux écritures tombent dans la même milliseconde.
     C'est ce qui rend changesSince() exact.
   - onCommit : prévenu APRÈS chaque écriture validée (transaction la plus
     externe seulement), pour que l'interface relise les données. Une erreur
     d'un abonné n'annule jamais une écriture déjà enregistrée.
   ========================================================= */
import { Dexie } from "dexie";
import type { AgendoDatabase } from "./database";
import { toRepositoryError } from "./errors";
import type { Id, Timestamp } from "../domain/schemas/common";

export interface DbContext {
  db: AgendoDatabase;
  /** Identifiant de cet appareil (champ updatedBy). */
  deviceId: Id;
  now: () => Date;
  /** Appelé après chaque écriture validée (lot 3.0 : rafraîchissement des écrans). */
  onCommit?: () => void;
}

/** Horloge de l'appareil (remplacée par une horloge réglable dans les tests). */
export function systemNow(): Date {
  return new Date();
}

/** Exécute fn dans une transaction lecture-écriture sur toutes les tables. */
export async function write<T>(ctx: DbContext, fn: () => Promise<T>): Promise<T> {
  // Appel imbriqué : il rejoint la transaction en cours, qui n'est pas encore validée
  const outermost = Dexie.currentTransaction === null;
  let result: T;
  try {
    result = await ctx.db.transaction("rw", ctx.db.tables, fn);
  } catch (error) {
    throw toRepositoryError(error);
  }
  if (outermost) {
    try {
      ctx.onCommit?.();
    } catch {
      // L'écriture est enregistrée : un abonné défaillant ne doit pas la faire passer pour un échec
    }
  }
  return result;
}

/** Lecture cohérente (transaction en lecture seule sur toutes les tables). */
export function read<T>(ctx: DbContext, fn: () => Promise<T>): Promise<T> {
  return ctx.db.transaction("r", ctx.db.tables, fn);
}

/**
 * Prochain horodatage, strictement croissant. À appeler DANS une transaction write().
 * Règle : TOUTE écriture qui fixe une date (migrations futures comprises) passe par ici ;
 * la détection des modifications (restauration des liens, D14) en dépend. Voir README.
 */
export async function nextStamp(ctx: DbContext): Promise<Timestamp> {
  const last = await ctx.db.meta.get("clock");
  let time = ctx.now().getTime();
  if (last !== undefined) time = Math.max(time, Date.parse(last.value) + 1);
  const stamp = new Date(time).toISOString() as Timestamp;
  await ctx.db.meta.put({ key: "clock", value: stamp });
  return stamp;
}
