/* =========================================================
   Fractions exactes en entiers BigInt

   Toute moyenne est une fraction num/den, en centièmes de note.
   BigInt n'a pas de limite de taille : même avec des coefficients
   très élevés et beaucoup de notes, aucun dépassement n'est possible,
   et aucun nombre à virgule n'intervient jamais.
   ========================================================= */

/** Fraction irréductible, dénominateur strictement positif. */
export interface Fraction {
  readonly num: bigint;
  readonly den: bigint;
}

/** PGCD de deux entiers, toujours positif (valeurs absolues des deux arguments). */
function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/** Crée une fraction réduite. Lève une erreur si le dénominateur est nul. */
export function fraction(num: bigint, den: bigint): Fraction {
  if (den === 0n) throw new RangeError("dénominateur nul");
  const sign = den < 0n ? -1n : 1n;
  const g = gcd(num, den);
  return { num: (sign * num) / g, den: (sign * den) / g };
}

/** Fraction entière à partir d'un entier JavaScript (centièmes). */
export function fromInteger(value: number): Fraction {
  if (!Number.isSafeInteger(value)) throw new RangeError("entier attendu");
  return { num: BigInt(value), den: 1n };
}

export function add(a: Fraction, b: Fraction): Fraction {
  return fraction(a.num * b.den + b.num * a.den, a.den * b.den);
}

/** Comparaison exacte : −1, 0 ou 1. */
export function compare(a: Fraction, b: Fraction): -1 | 0 | 1 {
  const d = a.num * b.den - b.num * a.den;
  return d < 0n ? -1 : d > 0n ? 1 : 0;
}

export function equals(a: Fraction, b: Fraction): boolean {
  return compare(a, b) === 0;
}

/** Vrai si la fraction est un entier (par ex. une moyenne arrondie, en centièmes). */
export function isInteger(f: Fraction): boolean {
  return f.den === 1n;
}

/**
 * Valeur entière en centièmes (ex. 43 dixièmes arrondis → 430).
 * Lève une erreur si la fraction n'est pas entière : utiliser d'abord un arrondi.
 */
export function toInteger(f: Fraction): number {
  if (!isInteger(f)) throw new RangeError("fraction non entière : arrondir d'abord");
  return Number(f.num);
}

/** Moyenne pondérée exacte Σ(valeur × poids) / Σ poids. `null` si la liste est vide. */
export function weightedMean(items: ReadonlyArray<{ value: Fraction; weight: bigint }>): Fraction | null {
  if (items.length === 0) return null;
  // Dénominateur commun : on additionne valeur × poids, puis on divise par la somme des poids
  let sum: Fraction = { num: 0n, den: 1n };
  let totalWeight = 0n;
  for (const { value, weight } of items) {
    sum = add(sum, fraction(value.num * weight, value.den));
    totalWeight += weight;
  }
  return fraction(sum.num, sum.den * totalWeight);
}
