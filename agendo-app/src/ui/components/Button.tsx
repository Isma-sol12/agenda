/* =========================================================
   Bouton Néon (maquettes : .bouton-principal, .bouton-second)

   - « primary » : dégradé de la marque ; « secondary » : carte ;
     « danger » : action destructive ; « ghost » : lien d'action discret.
   - busy : désactivé et annoncé occupé pendant une écriture (un seul
     enregistrement à la fois) ; busyLabel remplace alors le texte.
   ========================================================= */
import { forwardRef, type ButtonHTMLAttributes } from "react";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Toute la largeur (boutons de feuille du bas). */
  block?: boolean;
  busy?: boolean;
  busyLabel?: string | undefined;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", block = false, busy = false, busyLabel, className, disabled, type = "button", children, ...rest },
  ref,
) {
  const classes = [styles.button, styles[variant], block ? styles.block : undefined, className].filter(Boolean).join(" ");
  return (
    <button {...rest} ref={ref} type={type} className={classes} disabled={disabled === true || busy} aria-busy={busy || undefined}>
      {busy && busyLabel !== undefined ? busyLabel : children}
    </button>
  );
});
