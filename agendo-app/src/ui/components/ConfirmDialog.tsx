/* =========================================================
   Confirmation avant une action importante (archiver, restaurer…)

   - Feuille « alertdialog » : le message est lu à l'ouverture.
   - Le focus va sur « Annuler » : un appui involontaire sur Entrée ne
     confirme jamais une action destructive.
   - Pendant l'action : boutons désactivés, feuille non fermable.
   - onConfirm affiche lui-même ses erreurs (message, toast) ; un échec
     non géré rend simplement les boutons de nouveau utilisables.
   ========================================================= */
import { useId, useRef, useState, type ReactNode } from "react";
import { t } from "../../i18n";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import styles from "./ConfirmDialog.module.css";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  busyLabel?: string;
  /** Action destructive : bouton rouge. */
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
  /** Détail présenté avant de confirmer (ex. liste de ce qui sera retiré). */
  children?: ReactNode;
}

export function ConfirmDialog({ open, title, message, confirmLabel, busyLabel, danger = false, onConfirm, onCancel, children }: ConfirmDialogProps) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } catch {
      // Rien n'a été fait : l'élève peut réessayer ou annuler
    }
    setBusy(false);
  }

  return (
    <Sheet open={open} title={title} onClose={onCancel} role="alertdialog" dismissible={!busy} describedBy={`${id}-message`} initialFocus={cancel}>
      <p id={`${id}-message`} className={styles.message}>{message}</p>
      {children}
      <div className={styles.actions}>
        <Button ref={cancel} variant="secondary" block onClick={onCancel} disabled={busy}>{t("common.cancel")}</Button>
        <Button variant={danger ? "danger" : "primary"} block busy={busy} busyLabel={busyLabel} onClick={() => void confirm()}>{confirmLabel}</Button>
      </div>
    </Sheet>
  );
}
