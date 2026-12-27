/* =========================================================
   Centièmes : notes et coefficients stockés en entiers

   450 = 4,5 ; 525 = 5,25 ; 200 = coefficient ×2.
   La conversion depuis le texte saisi se fait caractère par caractère,
   sans jamais passer par un nombre à virgule (pas de 4.35 → 434).
   ========================================================= */
import { CentiSchema, type Centi } from "./schemas/common";

/** Valide un nombre et le transforme en Centi (lève une erreur sinon). */
export function toCenti(value: number): Centi {
  return CentiSchema.parse(value);
}

/** « 4 », « 4,5 », « 4.25 », « 0,05 » : 1 à 5 chiffres, puis 0 à 2 décimales (borne : MAX_CENTI). */
const DECIMAL_INPUT = /^(\d{1,5})(?:[.,](\d{1,2}))?$/;

/**
 * Convertit un texte saisi (virgule ou point) en centièmes.
 * Retourne `undefined` si le texte n'est pas un nombre accepté
 * (plus de 2 décimales, signe, exposant, espaces internes…).
 * Les espaces autour sont ignorés.
 */
export function parseCenti(input: string): Centi | undefined {
  const m = DECIMAL_INPUT.exec(input.trim());
  if (!m) return undefined;
  const units = Number(m[1]);
  const decimals = (m[2] ?? "").padEnd(2, "0");
  const result = CentiSchema.safeParse(units * 100 + Number(decimals));
  return result.success ? result.data : undefined;
}

export interface FormatCentiOptions {
  /** Séparateur décimal de la langue affichée (« , » en français). */
  separator?: string;
  /** Nombre minimal de décimales affichées (0, 1 ou 2). Les décimales non nulles sont toujours affichées. */
  minDecimals?: 0 | 1 | 2;
}

/**
 * Affiche des centièmes sans perte : 450 → « 4,5 », 525 → « 5,25 », 400 → « 4 ».
 * N'arrondit jamais : l'arrondi réglementaire est l'affaire du moteur de moyennes.
 */
export function formatCenti(value: Centi, options: FormatCentiOptions = {}): string {
  const { separator = ",", minDecimals = 0 } = options;
  const units = Math.floor(value / 100);
  let decimals = String(value % 100).padStart(2, "0");
  while (decimals.length > minDecimals && decimals.endsWith("0")) decimals = decimals.slice(0, -1);
  return decimals.length > 0 ? `${units}${separator}${decimals}` : String(units);
}
