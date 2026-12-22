/* =========================================================
   Zones à toucher de la vue semaine (refonte, étape 3)

   Un cours est dessiné sur sa durée réelle : 10 minutes = 11 px. Sa zone
   à toucher (le bouton) est calculée à part et peut dépasser le dessin,
   vers le haut et vers le bas, jusqu'à `TOUCH_TARGET` pixels (44 px).
   Règles, toutes vérifiées par les tests :
   - la zone contient toujours le dessin du cours, et jamais autre chose
     que de l'espace libre : elle ne recouvre ni le dessin ni la zone d'un
     autre cours, et reste dans la journée affichée ;
   - la place libre entre deux cours rapprochés est partagée à parts
     égales (un pixel à la fois, chacun son tour), donc sans chevauchement ;
   - les cours côte à côte (simultanés) ont chacun leur largeur : leurs zones
     ne se gênent pas ;
   - si 44 px sont impossibles (cours collés, bord de la grille), la zone prend
     toute la place libre : le test de bout en bout vérifie qu'aucun côté
     n'aurait pu grandir.
   Un cours trop court pour porter son texte (< `INSIDE_MIN` px, soit moins de
   29 minutes) l'affiche dans sa zone, juste au-dessous du dessin (sinon
   au-dessus) : nom puis salle sur deux lignes s'il y a la place, sinon sur une
   seule ligne, sinon nulle part (le nom accessible dit tout). Le texte ne
   recouvre jamais rien : il est dans l'espace libre de sa propre zone.
   ========================================================= */

/** Taille visée pour une cible tactile (pixels) : objectif interne d'Agendo ; WCAG 2.5.8 exige 24 px au minimum. */
export const TOUCH_TARGET = 44;
/** Hauteur de dessin à partir de laquelle le nom et la salle tiennent dedans, sur deux lignes (pixels). */
export const INSIDE_MIN = 31;
/** Place à réserver pour le texte d'un cours trop court : deux lignes (nom, salle), ou une seule en dernier recours (pixels). */
export const LABEL_TWO_LINES = 26;
export const LABEL_ONE_LINE = 14;

/** Cours à placer : dessin en pixels depuis le haut de la journée, largeur en fraction de la colonne (0 à 1). */
export interface ZoneInput {
  top: number;
  height: number;
  left: number;
  right: number;
}

export type LabelSide = "inside" | "below" | "above" | "none";

export interface Zone {
  /** Lignes du texte déporté (sans objet quand il est dans le dessin ou absent). */
  lines: 1 | 2;
  /** Pixels ajoutés au-dessus et au-dessous du dessin. */
  up: number;
  down: number;
  /** Où lire le nom et la salle : dans le dessin, juste au-dessous, juste au-dessus, ou nulle part (aucune place : le nom accessible les dit). */
  label: LabelSide;
}

const EPSILON = 1e-6;

/** Zones à toucher de tous les cours d'une colonne de jour. `columnHeight` : hauteur de la journée affichée (pixels). */
export function touchZones(inputs: readonly ZoneInput[], columnHeight: number, target = TOUCH_TARGET): Zone[] {
  const short = inputs.map((c) => c.height < INSIDE_MIN);
  const grown = inputs.map(() => ({ up: 0, down: 0 }));
  const zoneTop = (i: number) => (inputs[i] as ZoneInput).top - (grown[i] as { up: number }).up;
  const zoneBottom = (i: number) => (inputs[i] as ZoneInput).top + (inputs[i] as ZoneInput).height + (grown[i] as { down: number }).down;
  const sideBySide = (a: ZoneInput, b: ZoneInput) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > EPSILON;

  /** Le cours `i` peut-il gagner un pixel (vers le haut ou le bas) sans sortir de la journée ni toucher un autre cours ? */
  const canGrow = (i: number, direction: "up" | "down"): boolean => {
    const from = direction === "up" ? zoneTop(i) - 1 : zoneBottom(i);
    const to = from + 1;
    if (from < -EPSILON || to > columnHeight + EPSILON) return false;
    const me = inputs[i] as ZoneInput;
    return inputs.every((other, j) => j === i || !sideBySide(me, other) || (from >= zoneBottom(j) - EPSILON || to <= zoneTop(j) + EPSILON));
  };

  let progress = true;
  while (progress) {
    progress = false;
    inputs.forEach((c, i) => {
      const g = grown[i] as { up: number; down: number };
      // Un cours trop court pour son texte réserve d'abord la place de ses deux lignes (même au-delà de la cible) :
      // au-dessous, et si l'espace manque au-dessous, au-dessus
      const labelDirection = !short[i] || g.down >= LABEL_TWO_LINES ? undefined : canGrow(i, "down") ? "down" : g.up < LABEL_TWO_LINES && canGrow(i, "up") ? "up" : undefined;
      const direction =
        labelDirection ??
        (c.height + g.up + g.down < target ? (g.up <= g.down ? (["up", "down"] as const) : (["down", "up"] as const)).find((d) => canGrow(i, d)) : undefined);
      if (direction === undefined) return;
      g[direction] += 1;
      progress = true;
    });
  }

  const linesFor = (room: number): 0 | 1 | 2 => (room >= LABEL_TWO_LINES ? 2 : room >= LABEL_ONE_LINE ? 1 : 0);
  return inputs.map((_, i) => {
    const g = grown[i] as { up: number; down: number };
    if (!short[i]) return { up: g.up, down: g.down, label: "inside", lines: 2 };
    const below = linesFor(g.down);
    const above = linesFor(g.up);
    if (below === 0 && above === 0) return { up: g.up, down: g.down, label: "none", lines: 1 };
    // Au-dessous de préférence ; au-dessus seulement s'il y a plus de place (ex. dernier cours de la grille)
    return below >= above ? { up: g.up, down: g.down, label: "below", lines: below as 1 | 2 } : { up: g.up, down: g.down, label: "above", lines: above as 1 | 2 };
  });
}
