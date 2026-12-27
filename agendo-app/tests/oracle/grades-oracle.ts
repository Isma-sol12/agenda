/* =========================================================
   Oracle : seconde implémentation INDÉPENDANTE du moteur de moyennes

   Elle sert uniquement de référence dans les tests. Elle n'importe
   rien du moteur et procède autrement :
   - valeurs gardées en couples (numérateur, dénominateur) BigInt NON
     réduits (aucun PGCD) ;
   - arrondi par comparaison des distances aux deux multiples voisins
     (le moteur, lui, compare 2 × reste au diviseur) ;
   - boucles simples, sans fonctions partagées.
   Si le moteur et l'oracle divergent sur un tirage aléatoire, l'un
   des deux est faux : le test échoue avec le contre-exemple.
   ========================================================= */

export type OracleMode = "halfUp" | "halfDown" | "halfEven" | "down" | "up";
export interface OracleRounding {
  step: number | "none";
  mode: OracleMode;
}
export interface OracleRules {
  period: OracleRounding;
  annual: OracleRounding;
  general: OracleRounding;
  annualFrom: "rounded" | "exact";
  generalFrom: "rounded" | "exact";
  subjectWeighting: "equal" | "weighted";
  emptyPeriod: "skip" | "noResult";
  emptySubject: "skip" | "noResult";
}

/** Valeur en centièmes = n / d (non réduite). */
export type Ratio = [bigint, bigint];
export interface OracleLevel {
  exact: Ratio;
  rounded: Ratio;
}

/** Arrondi par distances : on compare x − bas et haut − x, multipliés par d pour rester entiers. */
export function oracleRound([n, d]: Ratio, rule: OracleRounding): Ratio {
  if (rule.step === "none") return [n, d];
  const s = BigInt(rule.step);
  // Plus grand multiple de s inférieur ou égal à n/d, en cherchant k tel que k·s·d ≤ n < (k+1)·s·d
  const k = n / (s * d);
  const low = k * s;
  const high = low + s;
  const distLow = n - low * d; // (x − bas) × d
  const distHigh = high * d - n; // (haut − x) × d
  let chooseHigh: boolean;
  if (rule.mode === "down") chooseHigh = false;
  else if (rule.mode === "up") chooseHigh = distLow !== 0n;
  else if (distLow < distHigh) chooseHigh = false;
  else if (distLow > distHigh) chooseHigh = true;
  else if (rule.mode === "halfUp") chooseHigh = true;
  else if (rule.mode === "halfDown") chooseHigh = false;
  else chooseHigh = (low / s) % 2n !== 0n; // halfEven : on garde le multiple pair
  return [chooseHigh ? high : low, 1n];
}

/** Moyenne pondérée de ratios, sans réduction. `null` si vide. */
function mean(items: Array<{ v: Ratio; w: bigint }>): Ratio | null {
  if (items.length === 0) return null;
  // Produit de tous les dénominateurs comme dénominateur commun
  let common = 1n;
  for (const it of items) common *= it.v[1];
  let num = 0n;
  let weights = 0n;
  for (const it of items) {
    num += ((it.v[0] * common) / it.v[1]) * it.w;
    weights += it.w;
  }
  return [num, common * weights];
}

export interface OracleSubject {
  weight: number;
  gradesByPeriod: Array<Array<{ value: number; weight: number }>>;
}

export interface OracleYear {
  subjects: Array<{ periods: Array<OracleLevel | null>; annual: OracleLevel | null }>;
  generalByPeriod: Array<OracleLevel | null>;
  general: OracleLevel | null;
}

function level(exact: Ratio | null, rule: OracleRounding): OracleLevel | null {
  return exact === null ? null : { exact, rounded: oracleRound(exact, rule) };
}

function combine(
  parts: Array<{ level: OracleLevel | null; w: number }>,
  from: "rounded" | "exact",
  empty: "skip" | "noResult",
  equal: boolean,
): Ratio | null {
  const items: Array<{ v: Ratio; w: bigint }> = [];
  for (const p of parts) {
    if (p.level === null) {
      if (empty === "noResult") return null;
      continue;
    }
    items.push({ v: from === "rounded" ? p.level.rounded : p.level.exact, w: equal ? 1n : BigInt(p.w) });
  }
  return mean(items);
}

export function oracleYear(periodWeights: number[], subjects: OracleSubject[], r: OracleRules): OracleYear {
  const out = subjects.map((s) => {
    const periods = s.gradesByPeriod.map((gs) => level(mean(gs.map((g) => ({ v: [BigInt(g.value), 1n] as Ratio, w: BigInt(g.weight) }))), r.period));
    const annual = level(
      combine(periods.map((p, i) => ({ level: p, w: periodWeights[i] ?? 0 })), r.annualFrom, r.emptyPeriod, false),
      r.annual,
    );
    return { periods, annual };
  });
  const generalByPeriod = periodWeights.map((_, i) =>
    level(
      combine(out.map((s, j) => ({ level: s.periods[i] ?? null, w: subjects[j]?.weight ?? 0 })), r.generalFrom, r.emptySubject, r.subjectWeighting === "equal"),
      r.general,
    ),
  );
  const general = level(
    combine(out.map((s, j) => ({ level: s.annual, w: subjects[j]?.weight ?? 0 })), r.generalFrom, r.emptySubject, r.subjectWeighting === "equal"),
    r.general,
  );
  return { subjects: out, generalByPeriod, general };
}

/** Égalité de deux valeurs n/d par produit en croix. */
export function sameValue(a: Ratio, b: { num: bigint; den: bigint }): boolean {
  return a[0] * b.den === b.num * a[1];
}
