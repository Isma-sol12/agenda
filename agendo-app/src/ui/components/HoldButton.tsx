/* =========================================================
   Bouton à maintenir pour une suppression annulable ensuite

   - Doigt ou souris : maintenir HOLD_MS ; relâché plus tôt, rien ne se passe.
   - Clavier : deux appuis remplacent le maintien. VoiceOver : « toucher
     deux fois et maintenir » transmet un vrai maintien.
   ========================================================= */
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import styles from "./HoldButton.module.css";

/** Durée du maintien, identique à celle de l'animation (HoldButton.module.css). */
export const HOLD_MS = 900;

export interface HoldButtonProps {
  label: string;
  /** Texte pendant le maintien. */
  holdingLabel: string;
  /** Texte après un premier appui au clavier. */
  againLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
}

export function HoldButton({ label, holdingLabel, againLabel, disabled = false, onConfirm }: HoldButtonProps) {
  const [state, setState] = useState<"idle" | "holding" | "armed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function start(event: PointerEvent) {
    if (event.button > 0) return;
    clearTimeout(timer.current); // deuxième doigt : un seul maintien à la fois
    setState("holding");
    timer.current = setTimeout(() => {
      setState("idle");
      onConfirm();
    }, HOLD_MS);
  }
  function stop() {
    clearTimeout(timer.current);
    setState((s) => (s === "holding" ? "idle" : s));
  }
  function onClick(event: MouseEvent) {
    // detail vaut 0 au clavier ; un toucher court ne supprime jamais
    if (event.detail > 0) return;
    if (state === "armed") onConfirm();
    else setState("armed");
  }

  return (
    <button
      type="button"
      className={state === "holding" ? `${styles.hold} ${styles.holding}` : styles.hold}
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onBlur={() => setState("idle")}
      onContextMenu={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <span className={styles.fill} aria-hidden="true" />
      <span className={styles.label} aria-live="polite">{state === "holding" ? holdingLabel : state === "armed" ? againLabel : label}</span>
    </button>
  );
}
