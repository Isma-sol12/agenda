/* =========================================================
   Choix unique en cartes ou en pastilles (maquette : type d'école,
   année 1re…4e, nombre de périodes)

   Boutons radio natifs (flèches du clavier, lecteurs d'écran), habillés
   en cartes. Aucune valeur n'est choisie à la place de l'élève.
   ========================================================= */
import { useId } from "react";
import styles from "./ChoiceGroup.module.css";

export interface ChoiceOption<V extends string | number> {
  value: V;
  label: string;
  /** Petite ligne sous le libellé (ex. « exemple »). */
  detail?: string | undefined;
  /** Emoji décoratif (non lu). */
  icon?: string | undefined;
}

export interface ChoiceGroupProps<V extends string | number> {
  legend: string;
  options: ReadonlyArray<ChoiceOption<V>>;
  value: V | undefined;
  onChange: (value: V) => void;
  /** « cards » : grandes cartes sur deux colonnes ; « chips » : pastilles sur une ligne. */
  variant?: "cards" | "chips";
  error?: string | undefined;
  hint?: string | undefined;
}

export function ChoiceGroup<V extends string | number>({ legend, options, value, onChange, variant = "cards", error, hint }: ChoiceGroupProps<V>) {
  const id = useId();
  const described = [hint === undefined ? undefined : `${id}-hint`, error === undefined ? undefined : `${id}-error`].filter(Boolean).join(" ");
  return (
    <fieldset className={styles.group} aria-describedby={described === "" ? undefined : described} aria-invalid={error !== undefined}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={variant === "chips" ? styles.chips : styles.cards}>
        {options.map((o) => (
          <label key={String(o.value)} className={styles.option}>
            <input type="radio" name={id} checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.icon !== undefined && <span className={styles.icon} aria-hidden="true">{o.icon}</span>}
            <span className={styles.text}>
              <span className={styles.label}>{o.label}</span>
              {o.detail !== undefined && <small className={styles.detail}>{o.detail}</small>}
            </span>
          </label>
        ))}
      </div>
      {hint !== undefined && <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
      {error !== undefined && <p id={`${id}-error`} role="alert" className={styles.error}>{error}</p>}
    </fieldset>
  );
}
