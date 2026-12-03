/* =========================================================
   Titre de section (maquettes : .section) : petites capitales grises,
   rouge pour « En retard », action facultative à droite (« Tout voir »).
   ========================================================= */
import styles from "./SectionHeader.module.css";

export interface SectionHeaderProps {
  title: string;
  id?: string;
  tone?: "default" | "danger";
  action?: { label: string; onClick: () => void };
}

export function SectionHeader({ title, id, tone = "default", action }: SectionHeaderProps) {
  return (
    <div className={styles.section}>
      <h2 id={id} className={tone === "danger" ? styles.danger : undefined}>{title}</h2>
      {action !== undefined && (
        <button type="button" className={styles.action} onClick={action.onClick}>{action.label}</button>
      )}
    </div>
  );
}
