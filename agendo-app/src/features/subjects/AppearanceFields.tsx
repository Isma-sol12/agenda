/* =========================================================
   Couleur et icône d'une matière (boutons radio accessibles)

   Partagé par l'ajout d'une matière et par la personnalisation des
   matières du catalogue pendant la configuration (étape 3.1).
   ========================================================= */
import { useId, type CSSProperties } from "react";
import type { Color, Icon } from "../../domain/schemas/common";
import { t } from "../../i18n";
import { colorLabel, type SubjectChoices } from "./subjects";
import styles from "./SubjectsPage.module.css";

interface Props {
  choices: SubjectChoices;
  color: Color;
  icon: Icon;
  onColor: (color: Color) => void;
  onIcon: (icon: Icon) => void;
}

export function AppearanceFields({ choices, color, icon, onColor, onIcon }: Props) {
  const id = useId();
  // Une couleur ou une icône hors palette (matière plus ancienne) reste proposée
  const colors = choices.colors.includes(color) ? choices.colors : [color, ...choices.colors];
  const icons = choices.icons.includes(icon) ? choices.icons : [icon, ...choices.icons];
  return (
    <>
      <fieldset className={styles.fieldset}>
        <legend className={styles.label}>{t("subjects.color")}</legend>
        <div className={styles.swatches}>
          {colors.map((c, index) => (
            <label key={c} className={styles.swatch} style={{ "--c": c } as CSSProperties}>
              <input type="radio" name={`${id}-color`} value={c} checked={c === color} onChange={() => onColor(c)} aria-label={colorLabel(c, index)} />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.label}>{t("subjects.icon")}</legend>
        <div className={styles.swatches}>
          {icons.map((i) => (
            <label key={i} className={styles.iconChoice}>
              <input type="radio" name={`${id}-icon`} value={i} checked={i === icon} onChange={() => onIcon(i)} aria-label={i} />
              <span aria-hidden="true">{i}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
