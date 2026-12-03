/* =========================================================
   États d'un écran : chargement, vide, erreur

   - Chargement : annoncé poliment (role="status").
   - Vide : titre, explication, action facultative.
   - Erreur : annoncée immédiatement (role="alert"), avec « Réessayer ».
   ========================================================= */
import type { ReactNode } from "react";
import { t } from "../../i18n";
import { Button } from "./Button";
import styles from "./States.module.css";

export function LoadingState({ label }: { label: string }) {
  return (
    <p className={styles.loading} role="status">
      <span className={styles.spinner} aria-hidden="true" />
      {label}
    </p>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <h2 className={styles.title}>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry, retryLabel = t("common.retry") }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <div className={styles.error} role="alert">
      <p>{message}</p>
      {onRetry !== undefined && <Button onClick={onRetry}>{retryLabel}</Button>}
    </div>
  );
}
