/* =========================================================
   Message temporaire (« toast »), avec « Annuler » facultatif

   - Une seule zone d'annonce, toujours présente (role="status") : les
     lecteurs d'écran lisent chaque nouveau message.
   - Un nouveau message remplace le précédent.
   - Durée : 5 s, 8 s avec une action (le temps de toucher « Annuler »).
   - L'action est exécutée une seule fois ; le message disparaît.
   ========================================================= */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { t } from "../../i18n";
import styles from "./Toast.module.css";

export interface ToastAction {
  label: string;
  onAction: () => void | Promise<void>;
}

export interface ToastOptions {
  action?: ToastAction;
  durationMs?: number;
}

interface ToastApi {
  show(message: string, options?: ToastOptions): void;
  dismiss(): void;
}

interface Current {
  id: number;
  message: string;
  action: ToastAction | undefined;
  durationMs: number;
}

export const TOAST_DURATION_MS = 5000;
export const TOAST_ACTION_DURATION_MS = 8000;

const ToastContext = createContext<ToastApi | undefined>(undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Current>();
  const counter = useRef(0);

  const dismiss = useCallback(() => setCurrent(undefined), []);
  const show = useCallback((message: string, options: ToastOptions = {}) => {
    counter.current += 1;
    const durationMs = options.durationMs ?? (options.action === undefined ? TOAST_DURATION_MS : TOAST_ACTION_DURATION_MS);
    setCurrent({ id: counter.current, message, action: options.action, durationMs });
  }, []);

  useEffect(() => {
    if (current === undefined) return;
    // Un nouveau message annule ce minuteur (nettoyage de l'effet) : il ne peut retirer que le sien
    const timer = setTimeout(() => setCurrent(undefined), current.durationMs);
    return () => clearTimeout(timer);
  }, [current]);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  const action = current?.action;

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className={styles.region} role="status" aria-live="polite">
        {current !== undefined && (
          <div key={current.id} className={styles.toast}>
            <span className={styles.message}>{current.message}</span>
            {action !== undefined && (
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  dismiss();
                  void action.onAction();
                }}
              >
                {action.label}
              </button>
            )}
            <button type="button" className={styles.close} aria-label={t("common.dismiss")} onClick={dismiss}>
              <span aria-hidden="true" className={styles.cross} />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (api === undefined) throw new Error("useToast() doit être utilisé dans <ToastProvider>");
  return api;
}
