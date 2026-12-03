/* =========================================================
   Service worker (vite-plugin-pwa, mode « prompt »)
   Une nouvelle version n'est jamais imposée : l'élève choisit
   quand recharger (pas de perte d'une saisie en cours).
   L'interface de mise à jour complète viendra avec le design system.
   ========================================================= */
import { registerSW } from "virtual:pwa-register";
import { t } from "../i18n";

export function setupServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  const updateSW = registerSW({
    onNeedRefresh() {
      if (window.confirm(`${t("update.available")}\n${t("update.reload")} ?`)) void updateSW(true);
    },
  });
}
