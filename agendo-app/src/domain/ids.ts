/* =========================================================
   Création des identifiants

   Tous les identifiants sont des UUID v4 tirés au hasard par le
   navigateur (crypto.randomUUID) : uniques sur tous les appareils,
   sans serveur, ce qui prépare la future synchronisation.
   ========================================================= */
import { IdSchema, type Id } from "./schemas/common";

/** Source d'aléa injectable (pour des tests reproductibles). */
export type UuidSource = () => string;

const browserUuid: UuidSource = () => crypto.randomUUID();

/**
 * Crée un nouvel identifiant.
 * La valeur produite est revérifiée : une source défaillante ne peut pas
 * introduire un identifiant invalide dans les données.
 */
export function newId(source: UuidSource = browserUuid): Id {
  return IdSchema.parse(source());
}

/** Vrai si la valeur est un identifiant valide. */
export function isId(value: unknown): value is Id {
  return IdSchema.safeParse(value).success;
}
