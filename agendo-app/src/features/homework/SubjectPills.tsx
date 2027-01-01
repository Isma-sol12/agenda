/* Choix de la matière (devoir, épreuve) : pastilles colorées sur une ligne qui défile, boutons radio natifs */
import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { Subject } from "../../domain/schemas/subject";
import { t } from "../../i18n";
import { subjectName } from "../subjects/subjects";
import styles from "./Homework.module.css";

interface Props {
  /** Préfixe des identifiants et nom du groupe de boutons radio. */
  name: string;
  legend: string;
  subjects: readonly Subject[];
  value: string;
  /** Matière choisie à l'ouverture : `chosen` désigne sa pastille (focus de départ). */
  initial: string;
  chosen: RefObject<HTMLInputElement>;
  error: string | undefined;
  disabled: boolean;
  onChange: (id: string) => void;
  children?: ReactNode;
}

export function SubjectPills({ name, legend, subjects, value, initial, chosen, error, disabled, onChange, children }: Props) {
  const pills = useRef<HTMLDivElement>(null);

  // Matière déjà choisie : sa pastille est montrée, même loin dans la ligne
  useEffect(() => {
    const row = pills.current as HTMLDivElement;
    const pill = row.querySelector("input:checked")?.parentElement;
    if (pill) row.scrollLeft = Math.max(0, pill.offsetLeft - row.offsetLeft - 16);
  }, []);

  return (
    <fieldset className={styles.fieldset} aria-describedby={error === undefined ? undefined : `${name}-error`} aria-invalid={error !== undefined}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.subjectPills} ref={pills}>
        {subjects.map((s) => (
          <label key={s.id} className={styles.subjectPill} style={{ "--c": s.color } as CSSProperties}>
            <input type="radio" name={`${name}-choice`} ref={s.id === initial ? chosen : undefined} checked={value === s.id} onChange={() => onChange(s.id)} disabled={disabled} />
            <span aria-hidden="true">{s.icon}</span>
            {subjectName(s)}
            {s.archivedAt !== undefined && t("homework.archivedSuffix")}
          </label>
        ))}
      </div>
      {error !== undefined && <p id={`${name}-error`} role="alert" className={styles.error}>{error}</p>}
      {children}
    </fieldset>
  );
}
