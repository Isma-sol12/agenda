/* =========================================================
   Champ de saisie avec étiquette, aide et erreur (maquettes : .lib, .champ)

   - L'aide et l'erreur sont reliées au champ (aria-describedby) : un
     lecteur d'écran les annonce ; l'erreur marque le champ invalide.
   - multiline : zone de texte (description d'un devoir).
   ========================================================= */
import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import styles from "./TextField.module.css";

interface FieldTexts {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}

export type TextFieldProps = FieldTexts &
  (
    | ({ multiline?: false } & Omit<InputHTMLAttributes<HTMLInputElement>, "id">)
    | ({ multiline: true } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id">)
  );

export function TextField(props: TextFieldProps) {
  const id = useId();
  const { label, hint, error, className, ...rest } = props;
  const described = [hint === undefined ? undefined : `${id}-hint`, error === undefined ? undefined : `${id}-error`].filter(Boolean).join(" ");
  const common = {
    id,
    className: [styles.input, className].filter(Boolean).join(" "),
    "aria-describedby": described === "" ? undefined : described,
    "aria-invalid": error !== undefined,
  };
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>{label}</label>
      {rest.multiline === true ? (
        <textarea {...stripMultiline(rest)} {...common} />
      ) : (
        <input {...stripMultiline(rest)} {...common} />
      )}
      {hint !== undefined && <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
      {error !== undefined && <p id={`${id}-error`} role="alert" className={styles.error}>{error}</p>}
    </div>
  );
}

function stripMultiline<T extends { multiline?: boolean }>(props: T): Omit<T, "multiline"> {
  const rest = { ...props };
  Reflect.deleteProperty(rest, "multiline");
  return rest;
}
