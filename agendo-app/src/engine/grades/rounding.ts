/* =========================================================
   Arrondis réglementaires, exacts

   Une valeur x (fraction de centièmes) est arrondie à un multiple du
   pas s (10 = dixième, 50 = demi-point) :
     q = x / s = n / d ;  k = floor(n / d) ;  reste r = n − k·d
   puis on compare 2·r à d (moins de la moitié, pile la moitié, plus).
   Tout est en entiers : 4,45 donne toujours 4,5 en « halfUp ».
   ========================================================= */
import type { RoundingMode, RoundingRule } from "../../domain/schemas/grading";
import { fraction, type Fraction } from "./fraction";

/**
 * Arrondit une valeur positive ou nulle au multiple de `step` (en centièmes) selon `mode`.
 * Retourne une fraction entière (en centièmes).
 */
export function roundToStep(x: Fraction, step: number, mode: RoundingMode): Fraction {
  if (x.num < 0n) throw new RangeError("valeur négative");
  if (!Number.isSafeInteger(step) || step <= 0) throw new RangeError("pas entier strictement positif attendu");
  const n = x.num;
  const d = x.den * BigInt(step);
  const k = n / d; // division entière (n ≥ 0 : c'est bien la partie entière)
  const twice = 2n * (n - k * d);
  let up: boolean;
  switch (mode) {
    case "down":
      up = false;
      break;
    case "up":
      up = twice > 0n;
      break;
    case "halfUp":
      up = twice >= d;
      break;
    case "halfDown":
      up = twice > d;
      break;
    case "halfEven":
      up = twice > d || (twice === d && k % 2n === 1n);
      break;
  }
  return fraction((up ? k + 1n : k) * BigInt(step), 1n);
}

/** Applique la règle d'un niveau : arrondi, ou valeur exacte si le pas est « none ». */
export function applyRounding(x: Fraction, rule: RoundingRule): Fraction {
  return rule.step === "none" ? x : roundToStep(x, rule.step, rule.mode);
}
