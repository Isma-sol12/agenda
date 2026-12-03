/* =========================================================
   Liste déroulante native (maquette : canton, établissement)

   Le menu natif du téléphone reste utilisé (accessible, familier).
   Étiquette, aide et erreur reliées comme dans TextField.
   ========================================================= */
import { useId, type SelectHTMLAttributes } from "react";
import styles from "./TextField.module.css";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "children"> {
  label: string;
  options: readonly SelectOption[];
  /** Première ligne vide (« Choisis… ») tant que rien n'est choisi. */
  placeholder?: string | undefined;
  hint?: string | undefined;
  error?: string | undefined;
}

export function SelectField({ label, options, placeholder, hint, error, className, ...rest }: SelectFieldProps) {
  const id = useId();
  const described = [hint === undefined ? undefined : `${id}-hint`, error === undefined ? undefined : `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>{label}</label>
      <select
        {...rest}
        id={id}
        className={[styles.input, styles.select, className].filter(Boolean).join(" ")}
        aria-describedby={described === "" ? undefined : described}
        aria-invalid={error !== undefined}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      {hint !== undefined && <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
      {error !== undefined && <p id={`${id}-error`} role="alert" className={styles.error}>{error}</p>}
    </div>
  );
}
