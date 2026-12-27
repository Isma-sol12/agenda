/* =========================================================
   Mode secours : la base ne peut pas être ouverte

   Rien n'est écrit ni effacé. On explique la situation et on propose
   de télécharger les données brutes (tout ce qui a pu être lu).
   La réinitialisation (qui exige cet export) viendra avec l'écran
   Sauvegarde.
   ========================================================= */
import { useState } from "react";
import type { RescueMode } from "../db/open";
import { t, type TranslationKey } from "../i18n";
import { downloadText } from "./download";
import styles from "./RescueNotice.module.css";

const REASONS: Record<RescueMode["reason"], TranslationKey> = {
  unavailable: "db.rescue.unavailable",
  newerVersion: "db.rescue.newerVersion",
  migrationFailed: "db.rescue.migrationFailed",
  openFailed: "db.rescue.openFailed",
};

export function RescueNotice({ rescue, download = downloadText }: { rescue: RescueMode; download?: typeof downloadText }) {
  const [info, setInfo] = useState<string>();

  async function exportRaw() {
    const raw = await rescue.exportRawData().catch(() => undefined);
    if (raw === undefined) {
      setInfo(t("db.rescue.noData"));
      return;
    }
    download(`agendo-brut-${raw.exportedAt.slice(0, 10)}.json`, JSON.stringify(raw));
    setInfo(t("db.rescue.downloadHint"));
  }

  return (
    <div className={styles.card} role="alert">
      <h2 className={styles.title}>{t("db.rescue.title")}</h2>
      <p>{t(REASONS[rescue.reason])}</p>
      {rescue.reason !== "unavailable" && (
        <button type="button" className={styles.button} onClick={() => void exportRaw()}>{t("db.rescue.download")}</button>
      )}
      {info !== undefined && <p className={styles.info}>{info}</p>}
    </div>
  );
}
