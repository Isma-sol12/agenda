import { describe, expect, it } from "vitest";
import { INSIDE_MIN, LABEL_ONE_LINE, LABEL_TWO_LINES, TOUCH_TARGET, touchZones, type ZoneInput } from "./touch-zones";

/** Cours de la colonne entière (largeur 0 à 1). */
const full = (top: number, height: number): ZoneInput => ({ top, height, left: 0, right: 1 });
const size = (c: ZoneInput, z: { up: number; down: number }) => c.height + z.up + z.down;

describe("touchZones : zone à toucher agrandie à part, durée réelle conservée", () => {
  it("un cours assez haut garde sa zone telle quelle, texte dans le dessin", () => {
    expect(touchZones([full(100, 64)], 640)).toEqual([{ up: 0, down: 0, label: "inside", lines: 2 }]);
    expect(touchZones([full(100, TOUCH_TARGET)], 640)).toEqual([{ up: 0, down: 0, label: "inside", lines: 2 }]);
  });

  it("un cours de 30 minutes (32 px) grandit à parts égales jusqu'à 44 px, texte dans le dessin", () => {
    expect(touchZones([full(200, 32)], 640)).toEqual([{ up: 6, down: 6, label: "inside", lines: 2 }]);
  });

  it("un cours de 10 minutes (11 px) : deux lignes de texte au-dessous, puis le reste au-dessus pour atteindre 44 px", () => {
    const [z] = touchZones([full(200, 11)], 640);
    expect(z).toEqual({ up: 7, down: LABEL_TWO_LINES, label: "below", lines: 2 });
    expect(size(full(200, 11), z as never)).toBe(TOUCH_TARGET);
  });

  it("un cours de 20 minutes (21 px) réserve aussi ses deux lignes : la zone dépasse alors un peu 44 px", () => {
    const [z] = touchZones([full(200, 21)], 640);
    expect(z).toMatchObject({ label: "below", lines: 2, down: LABEL_TWO_LINES });
    expect(size(full(200, 21), z as never)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  });

  it("limite entre texte dans le dessin et texte déporté : INSIDE_MIN", () => {
    expect(touchZones([full(200, INSIDE_MIN - 0.5)], 640)[0]?.label).toBe("below");
    expect(touchZones([full(200, INSIDE_MIN)], 640)[0]?.label).toBe("inside");
  });

  it("en haut de la journée : la zone ne sort pas, elle grandit vers le bas", () => {
    expect(touchZones([full(0, 11)], 640)[0]).toEqual({ up: 0, down: 33, label: "below", lines: 2 });
  });

  it("en bas de la journée : la zone grandit vers le haut et le texte passe au-dessus", () => {
    expect(touchZones([full(629, 11)], 640)[0]).toEqual({ up: 33, down: 0, label: "above", lines: 2 });
  });

  it("dans une journée trop courte, ni vers le haut ni vers le bas : zone = dessin, aucun texte déporté", () => {
    expect(touchZones([full(0, 11)], 11)).toEqual([{ up: 0, down: 0, label: "none", lines: 1 }]);
  });

  it("peu de place au-dessous : le texte tient sur une ligne ; moins encore, il passe au-dessus s'il y a mieux", () => {
    // 20 px libres au-dessous (cours suivant), rien au-dessus : une seule ligne au-dessous
    const [a] = touchZones([full(0, 11), full(31, 11)], 640);
    expect(a).toMatchObject({ label: "below", lines: 1 });
    expect(a?.down).toBeGreaterThanOrEqual(LABEL_ONE_LINE);
    expect(a?.down).toBeLessThan(LABEL_TWO_LINES);
    // 8 px libres au-dessous, beaucoup au-dessus : la place des deux lignes est prise au-dessus, le texte y passe
    const [b] = touchZones([full(200, 11), full(219, 11)], 640);
    expect(b).toMatchObject({ label: "above", lines: 2, up: LABEL_TWO_LINES });
  });

  it("deux cours rapprochés se partagent l'espace libre, sans se toucher", () => {
    const a = full(0, 11); // collé au haut de la journée : ne peut grandir que vers le bas
    const b = full(31, 11); // 20 px libres entre les deux, de la place au-dessous
    const [za, zb] = touchZones([a, b], 640) as [ReturnType<typeof touchZones>[number], ReturnType<typeof touchZones>[number]];
    expect(a.top + a.height + za.down).toBeLessThanOrEqual(b.top - zb.up);
    expect(za.down + zb.up).toBe(20); // tout l'espace libre est utilisé, sans recouvrement
    expect(size(a, za)).toBeLessThan(TOUCH_TARGET); // 44 px impossibles ici : l'espace manque
    expect(size(b, zb)).toBeGreaterThanOrEqual(TOUCH_TARGET);
    expect(zb.label).toBe("below");
  });

  it("un cours qui n'a pas besoin de toute sa part laisse le reste à son voisin", () => {
    const tall = full(100, 40); // a besoin de 4 px seulement
    const small = full(160, 11); // 20 px libres entre les deux
    const [zt, zs] = touchZones([tall, small], 640) as [ReturnType<typeof touchZones>[number], ReturnType<typeof touchZones>[number]];
    expect(size(tall, zt)).toBe(TOUCH_TARGET);
    expect(zt.down + zs.up).toBeLessThanOrEqual(20);
    expect(size(small, zs)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  });

  it("cours collés : aucune place libre entre eux ; celui du milieu n'a nulle part où mettre son texte", () => {
    expect(touchZones([full(100, 11), full(111, 11)], 640)).toEqual([
      { up: 33, down: 0, label: "above", lines: 2 },
      { up: 0, down: 33, label: "below", lines: 2 },
    ]);
    const stuck = touchZones([full(100, 11), full(111, 11), full(122, 11)], 640);
    expect(stuck[1]).toEqual({ up: 0, down: 0, label: "none", lines: 1 });
  });

  it("cours simultanés (côte à côte) : leurs zones ne se gênent pas", () => {
    const left: ZoneInput = { top: 100, height: 11, left: 0, right: 0.5 };
    const right: ZoneInput = { top: 105, height: 11, left: 0.5, right: 1 };
    const [zl, zr] = touchZones([left, right], 640);
    expect(size(left, zl as never)).toBe(TOUCH_TARGET);
    expect(size(right, zr as never)).toBe(TOUCH_TARGET);
  });

  it("un cours simultané ne peut pas grandir sur un cours voisin qui le recouvre en largeur", () => {
    const wide = full(120, 40);
    const small: ZoneInput = { top: 100, height: 11, left: 0, right: 0.5 }; // juste au-dessus, côté gauche
    const [zw, zs] = touchZones([wide, small], 640) as [ReturnType<typeof touchZones>[number], ReturnType<typeof touchZones>[number]];
    expect(small.top + small.height + zs.down).toBeLessThanOrEqual(wide.top - zw.up);
  });

  it("une cible différente se règle (paramètre)", () => {
    expect(touchZones([full(200, 32)], 640, 24)).toEqual([{ up: 0, down: 0, label: "inside", lines: 2 }]);
  });

  it("propriétés sur des journées tirées au hasard : jamais de chevauchement, toujours dans la journée, 44 px ou plus aucune place", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let round = 0; round < 200; round++) {
      const inputs: ZoneInput[] = [];
      let top = random() * 20;
      for (let i = 0; i < 1 + Math.floor(random() * 8); i++) {
        const height = 5 + random() * 70;
        const lanes = 1 + Math.floor(random() * 3);
        const lane = Math.floor(random() * lanes);
        inputs.push({ top, height, left: lane / lanes, right: (lane + 1) / lanes });
        top += height + (random() < 0.4 ? 0 : random() * 30);
      }
      const columnHeight = top + random() * 20;
      const zones = touchZones(inputs, columnHeight);
      const rect = (i: number) => ({ top: (inputs[i] as ZoneInput).top - (zones[i] as { up: number }).up, bottom: (inputs[i] as ZoneInput).top + (inputs[i] as ZoneInput).height + (zones[i] as { down: number }).down });
      inputs.forEach((a, i) => {
        const r = rect(i);
        expect(r.top).toBeGreaterThanOrEqual(-1e-6);
        expect(r.bottom).toBeLessThanOrEqual(columnHeight + 1e-6);
        inputs.forEach((b, j) => {
          if (i === j || Math.min(a.right, b.right) - Math.max(a.left, b.left) <= 1e-6) return;
          const o = rect(j);
          // zone de i et zone de j ne se recouvrent pas, ni le dessin de j (inclus dans sa zone)
          expect(Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top)).toBeLessThanOrEqual(1e-6);
        });
        const z = zones[i] as ReturnType<typeof touchZones>[number];
        // le texte déporté a toujours la place qu'il annonce
        if (z.label === "below" || z.label === "above") expect(z.label === "below" ? z.down : z.up).toBeGreaterThanOrEqual(z.lines === 2 ? LABEL_TWO_LINES : LABEL_ONE_LINE);
        const total = r.bottom - r.top;
        if (total < TOUCH_TARGET - 1) {
          // plus aucune place d'un pixel, des deux côtés
          const blockedUp = r.top < 1 || inputs.some((b, j) => j !== i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1e-6 && rect(j).bottom > r.top - 1 + 1e-6 && rect(j).top < r.top - 1e-6 + 1);
          const blockedDown = r.bottom > columnHeight - 1 || inputs.some((b, j) => j !== i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1e-6 && rect(j).top < r.bottom + 1 - 1e-6 && rect(j).bottom > r.bottom + 1e-6);
          expect(blockedUp && blockedDown, `cours ${i} de la journée ${round}`).toBe(true);
        }
      });
    }
  });
});
