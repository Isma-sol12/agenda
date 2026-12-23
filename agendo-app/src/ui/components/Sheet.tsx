/* =========================================================
   Feuille du bas (maquettes : .voile, .feuille, .tirette)

   Fenêtre modale accessible, sans <dialog> natif (non géré partout) :
   - role="dialog" (ou "alertdialog"), aria-modal, titre relié ;
   - le focus entre dans la feuille, y reste (Tab / Maj+Tab) et revient
     ensuite sur l'élément qui l'avait ouverte ;
   - le reste de la page devient inerte et ne défile plus ;
   - Échap ou un toucher sur le voile ferment la feuille, sauf si
     dismissible est faux (pendant un enregistrement).
   ========================================================= */
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { t } from "../../i18n";
import { Icon } from "./Icon";
import styles from "./Sheet.module.css";

export interface SheetProps {
  open: boolean;
  title: string;
  /** Pictogramme devant le titre : l'en-tête reçoit alors aussi un bouton « Fermer ». */
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  role?: "dialog" | "alertdialog";
  /** Échap et voile ferment la feuille (faux pendant un enregistrement). */
  dismissible?: boolean;
  /** Identifiant du texte qui décrit la feuille (confirmation). */
  describedBy?: string;
  /** Élément à focaliser à l'ouverture (sinon : le premier élément focalisable). */
  initialFocus?: RefObject<HTMLElement | null>;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Sheet(props: SheetProps) {
  if (!props.open) return null;
  return createPortal(<SheetPanel {...props} />, document.body);
}

function SheetPanel({ title, icon, onClose, children, role = "dialog", dismissible = true, describedBy, initialFocus }: SheetProps) {
  const id = useId();
  const host = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Lu au premier rendu, AVANT qu'un champ autoFocus ne prenne le focus
  const opener = useRef(document.activeElement);

  useEffect(() => {
    const previous = opener.current;
    const box = panel.current as HTMLDivElement;
    // Un champ déjà focalisé (autoFocus) garde le focus
    if (!box.contains(document.activeElement)) {
      const target = initialFocus?.current ?? box.querySelector<HTMLElement>(FOCUSABLE) ?? box;
      target.focus();
    }
    const others = [...document.body.children].filter((el) => el !== host.current && !el.hasAttribute("inert"));
    for (const el of others) el.setAttribute("inert", "");
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      for (const el of others) el.removeAttribute("inert");
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
    // Ouverture seulement : le focus initial n'est pas redonné à chaque rendu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      if (dismissible) onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [...(panel.current as HTMLDivElement).querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items.at(-1);
    if (first === undefined || last === undefined) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div ref={host} className={styles.host}>
      <div className={styles.scrim} aria-hidden="true" onClick={dismissible ? onClose : undefined} />
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={styles.sheet}
        onKeyDown={onKeyDown}
      >
        <div className={styles.handle} aria-hidden="true" />
        {icon === undefined ? (
          <h2 id={`${id}-title`} className={styles.title}>{title}</h2>
        ) : (
          <div className={styles.head}>
            {icon}
            <h2 id={`${id}-title`} className={styles.headTitle}>{title}</h2>
            <button type="button" className={styles.close} aria-label={t("common.close")} disabled={!dismissible} onClick={onClose}>
              <Icon name="close" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
