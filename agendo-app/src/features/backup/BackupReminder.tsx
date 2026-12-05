/* =========================================================
   Rappel d'export (étape 3.2), en haut de chaque onglet

   Affiché 30 jours après le dernier export (sans export : 30 jours après
   le premier lancement), seulement s'il y a des données. « Plus tard »
   le cache jusqu'à la prochaine ouverture d'Agendo. Jamais sur l'écran
   Sauvegarde lui-même, ni en mode secours.
   ========================================================= */
import { useState } from "react";
import { Link, useLocation } from "react-router";
import { useDatabase } from "../../app/database";
import { useNow } from "../../app/clock";
import type { ReadyDatabase } from "../../db/open";
import { formatDisplayInstant } from "../../domain/display-date";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { isReminderDue } from "./backup";
import { useDataset } from "./useBackupStatus";
import styles from "./Backup.module.css";

export const BACKUP_PATH = "/settings/backup";
const ICON = "💾";

export function BackupReminder() {
  const db = useDatabase();
  const { pathname } = useLocation();
  const [later, setLater] = useState(false);
  if (db.status !== "ready" || later || pathname === BACKUP_PATH) return null;
  return <Reminder db={db} onLater={() => setLater(true)} />;
}

function Reminder({ db, onLater }: { db: ReadyDatabase; onLater: () => void }) {
  const { state } = useDataset(db);
  const now = useNow();
  if (state.status !== "ready" || !isReminderDue(state.data, now)) return null;
  const last = state.data.settings?.lastBackupAt;
  return (
    <section className={styles.reminder} aria-label={t("backup.reminder.label")}>
      <span className={styles.reminderIcon} aria-hidden="true">{ICON}</span>
      <div className={styles.reminderBody}>
        <p className={styles.reminderTitle}>{last === undefined ? t("backup.reminder.never") : t("backup.reminder.old", { date: formatDisplayInstant(last).date })}</p>
        <p className={styles.note}>{t("backup.reminder.text")}</p>
        <div className={styles.reminderActions}>
          <Link to={BACKUP_PATH} className={styles.reminderLink}>{t("backup.reminder.export")}</Link>
          <Button variant="ghost" onClick={onLater}>{t("backup.reminder.later")}</Button>
        </div>
      </div>
    </section>
  );
}
