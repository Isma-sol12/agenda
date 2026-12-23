/* Nom d'une matière dans une case étroite de la vue semaine. */
import type { Subject } from "../../domain/schemas/subject";
import { isTranslationKey, t } from "../../i18n";
import { subjectName } from "../subjects/subjects";

/** Au-delà, un nom sans forme courte (matière de l'élève) passe à la ligne au lieu de rapetisser toute la grille. */
const MAX_ONE_LINE = 10;

export interface CellName {
  /** « Maths », « Français ». */
  text: string;
  /** « Franç. » : utilisé pour toute la grille quand les noms entiers seraient trop petits. */
  abbr: string;
  wrap: boolean;
}

/** Un nom choisi par l'élève n'est jamais abrégé. */
export function cellName(subject: Pick<Subject, "customName" | "catalogKey">): CellName {
  const variant = (kind: "short" | "abbr", fallback: string) => {
    const key = `subject.${kind}.${String(subject.catalogKey)}`;
    return subject.customName === undefined && isTranslationKey(key) ? t(key) : fallback;
  };
  const text = variant("short", subjectName(subject));
  return { text, abbr: variant("abbr", text), wrap: text.length > MAX_ONE_LINE };
}
