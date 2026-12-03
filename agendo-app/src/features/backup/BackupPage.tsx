/* =========================================================
   Réglages → Sauvegarde (étape 3.2)

   - Exporter : fichier agendo-AAAA-MM-JJ.json téléchargé sur l'appareil
     (aucun envoi réseau), date du dernier export notée.
   - Restaurer : fichier contrôlé AVANT toute écriture ; aperçu clair ;
     copie de sécurité automatique et remplacement en une transaction ;
     « Annuler la restauration » ensuite.
   - Copies de sécurité : les dernières, remises en place sur confirmation.
   - Protection du stockage : état et demande au navigateur.
   ========================================================= */
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router";
import { useDatabase } from "../../app/database";
import { downloadText } from "../../app/download";
import { RescueNotice } from "../../app/RescueNotice";
import { useNow } from "../../app/clock";
import type { SnapshotSummary } from "../../db/backup";
import { MAX_SNAPSHOTS } from "../../db/migrations";
import type { ReadyDatabase } from "../../db/open";
import { warningMessage, type BackupWarning } from "../../services/backup";
import { BACKUP_REMINDER_DAYS, checkStorageHealth, requestPersistentStorage, type StorageHealth } from "../../services/storage-health";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Card } from "../../ui/components/Card";
import { ConfirmDialog } from "../../ui/components/ConfirmDialog";
import { ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { exportData, markExported, prepareRestore, restoreCopy, restoreFromFile, type PreparedRestore } from "./actions";
import { countsSummary, formatWhen, isReminderDue, restoreErrorMessage } from "./backup";
import { RestorePreview } from "./RestorePreview";
import { useBackupStatus } from "./useBackupStatus";
import styles from "./Backup.module.css";

const ICONS = { export: "💾", restore: "♻️", storage: "🔒", copies: "🛟" };
const BACK_ARROW = "‹";

export function BackupPage() {
  const db = useDatabase();
  return (
    <section aria-labelledby="page-title">
      <Link to="/settings" className={styles.back}>
        <span aria-hidden="true">{BACK_ARROW}</span>
        {t("backup.back")}
      </Link>
      <h1 id="page-title" className={styles.pageTitle}>{t("backup.title")}</h1>
      {db.status === "loading" && <LoadingState label={t("db.opening")} />}
      {db.status === "rescue" && <RescueNotice rescue={db} />}
      {db.status === "ready" && <BackupContent db={db} />}
    </section>
  );
}

function BackupContent({ db }: { db: ReadyDatabase }) {
  const { state, retry } = useBackupStatus(db);
  const now = useNow();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [warnings, setWarnings] = useState<BackupWarning[]>([]);
  const [reading, setReading] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const [prepared, setPrepared] = useState<PreparedRestore>();
  const [undoId, setUndoId] = useState<string>();
  const [undoing, setUndoing] = useState(false);
  const [copy, setCopy] = useState<SnapshotSummary>();

  if (state.status === "loading") return <LoadingState label={t("backup.loading")} />;
  if (state.status === "error") return <ErrorState message={t("backup.error.load")} onRetry={retry} />;
  const { data, snapshots } = state.data;
  const lastBackupAt = data.settings?.lastBackupAt;

  /** Fichier produit et téléchargé, puis date notée (le fichier est déjà donné : si la date ne peut
   * pas être notée, le rappel reviendra simplement). */
  async function saveFile() {
    const file = await exportData(db);
    downloadText(file.fileName, file.text);
    await markExported(db, file.exportedAt).catch(() => undefined);
    return file;
  }

  async function exportNow() {
    setExporting(true);
    setExportError(false);
    try {
      const file = await saveFile();
      setWarnings(file.warnings);
      toast.show(t("backup.export.done", { file: file.fileName }));
    } catch {
      setExportError(true);
    }
    setExporting(false);
  }

  /** Copie des données actuelles, proposée avant de les remplacer. */
  async function downloadCurrent() {
    try {
      await saveFile();
    } catch {
      toast.show(t("backup.export.error"));
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Le même fichier pourra être choisi de nouveau
    event.target.value = "";
    if (file === undefined) return;
    setReading(true);
    setRefusal(undefined);
    try {
      const result = await prepareRestore(db, file);
      if (result.ok) setPrepared(result.prepared);
      else setRefusal(result.message);
    } catch {
      setRefusal(t("backup.restore.error"));
    }
    setReading(false);
  }

  async function undo(snapshotId: string) {
    setUndoing(true);
    try {
      await restoreCopy(db, snapshotId);
      setUndoId(undefined);
      toast.show(t("backup.undo.done"));
    } catch (error) {
      toast.show(restoreErrorMessage(error));
    }
    setUndoing(false);
  }

  /** Après une restauration réussie : « Annuler » dans le message et sur l'écran. */
  function restored(message: string, snapshotId: string) {
    setUndoId(snapshotId);
    toast.show(message, { action: { label: t("common.undo"), onAction: () => undo(snapshotId) } });
  }

  async function confirmRestore(acknowledged: boolean) {
    const snapshotId = await restoreFromFile(db, prepared as PreparedRestore, acknowledged);
    setPrepared(undefined);
    restored(t("backup.restore.done"), snapshotId);
  }

  async function confirmCopy(target: SnapshotSummary) {
    try {
      const snapshotId = await restoreCopy(db, target.id);
      restored(t("backup.snapshots.done"), snapshotId);
    } catch (error) {
      toast.show(restoreErrorMessage(error));
    }
    setCopy(undefined);
  }

  const due = isReminderDue(data, now);

  return (
    <>
      <p className={styles.note}>{t("backup.intro")}</p>
      <div className={styles.stack}>
        {undoId !== undefined && (
          <Card className={styles.undo} role="region" aria-labelledby="undo-title">
            <h2 id="undo-title" className={styles.cardTitle}>{t("backup.undo.title")}</h2>
            <p className={styles.text}>{t("backup.undo.text")}</p>
            <Button variant="secondary" busy={undoing} busyLabel={t("backup.undo.busy")} onClick={() => void undo(undoId)}>{t("backup.undo.button")}</Button>
          </Card>
        )}

        <Card>
          <h2 className={styles.cardTitle}>
            <span aria-hidden="true" className={styles.icon}>{ICONS.export}</span>
            {t("backup.export.title")}
          </h2>
          <p className={styles.status}>
            <strong className={styles.statusLabel}>{t("backup.last.title")}</strong>
            <span>{lastBackupAt === undefined ? t("backup.last.never") : t("backup.last.value", { when: formatWhen(lastBackupAt) })}</span>
          </p>
          {due && lastBackupAt !== undefined && <p className={styles.warning}>{t("backup.last.due", { days: BACKUP_REMINDER_DAYS })}</p>}
          <p className={styles.text}>{t("backup.export.text")}</p>
          <Button block busy={exporting} busyLabel={t("backup.export.busy")} onClick={() => void exportNow()}>{t("backup.export.button")}</Button>
          {exportError && <p role="alert" className={styles.error}>{t("backup.export.error")}</p>}
          {warnings.length > 0 && (
            <div className={styles.afterExport}>
              <h3 className={styles.subTitle}>{t("backup.export.warningsTitle")}</h3>
              <ul className={styles.warnings}>
                {warnings.map((w) => (
                  <li key={w.code} className={w.code === "plainText" ? styles.info : styles.warning}>{warningMessage(w)}</li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card>
          <h2 className={styles.cardTitle}>
            <span aria-hidden="true" className={styles.icon}>{ICONS.restore}</span>
            {t("backup.restore.title")}
          </h2>
          <p className={styles.text}>{t("backup.restore.text")}</p>
          <input ref={input} type="file" accept="application/json,.json" hidden aria-label={t("backup.restore.fileLabel")} onChange={(e) => void onFile(e)} />
          <Button variant="secondary" block busy={reading} busyLabel={t("backup.restore.reading")} onClick={() => input.current?.click()}>{t("backup.restore.choose")}</Button>
          {refusal !== undefined && <p role="alert" className={styles.error}>{refusal}</p>}
        </Card>

        <StorageCard />

        <Card>
          <h2 className={styles.cardTitle}>
            <span aria-hidden="true" className={styles.icon}>{ICONS.copies}</span>
            {t("backup.snapshots.title")}
          </h2>
          <p className={styles.text}>{t("backup.snapshots.text", { count: MAX_SNAPSHOTS })}</p>
          {snapshots.length === 0 ? (
            <p className={styles.note}>{t("backup.snapshots.none")}</p>
          ) : (
            <ul className={styles.copies}>
              {snapshots.map((s) => (
                <li key={s.id} className={styles.copy}>
                  <p className={styles.copyTitle}>{t("backup.snapshots.when", { when: formatWhen(s.createdAt) })}</p>
                  <p className={styles.note}>{t(`backup.snapshots.reason.${s.reason}`)}</p>
                  <p className={styles.note}>{countsSummary(s.counts)}</p>
                  {s.restorable ? (
                    <Button variant="secondary" aria-label={t("backup.snapshots.restoreLabel", { when: formatWhen(s.createdAt) })} onClick={() => setCopy(s)}>
                      {t("backup.snapshots.restore")}
                    </Button>
                  ) : (
                    <p className={styles.note}>{t("backup.snapshots.notRestorable")}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {prepared !== undefined && (
        <RestorePreview prepared={prepared} onCancel={() => setPrepared(undefined)} onConfirm={confirmRestore} onDownloadCurrent={() => void downloadCurrent()} />
      )}
      <ConfirmDialog
        open={copy !== undefined}
        title={t("backup.snapshots.confirmTitle")}
        message={copy === undefined ? "" : t("backup.snapshots.confirmText", { when: formatWhen(copy.createdAt) })}
        confirmLabel={t("backup.snapshots.restore")}
        busyLabel={t("backup.preview.busy")}
        danger
        onConfirm={() => confirmCopy(copy as SnapshotSummary)}
        onCancel={() => setCopy(undefined)}
      />
    </>
  );
}

type PersistState = StorageHealth["persisted"] | "loading";

/** Protection du stockage : état réel du navigateur, et demande. */
function StorageCard() {
  const toast = useToast();
  const [persisted, setPersisted] = useState<PersistState>("loading");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let active = true;
    void checkStorageHealth().then((health) => {
      if (active) setPersisted(health.persisted);
    });
    return () => {
      active = false;
    };
  }, []);

  async function ask() {
    setAsking(true);
    const result = await requestPersistentStorage();
    setAsking(false);
    if (result === "granted" || result === "alreadyPersisted") {
      setPersisted(true);
      toast.show(t("backup.storage.granted"));
    } else {
      toast.show(t(result === "denied" ? "backup.storage.denied" : "backup.storage.unsupported"));
    }
  }

  if (persisted === "loading") return null;
  const text = persisted === true ? "backup.storage.persisted" : persisted === false ? "backup.storage.notPersisted" : "backup.storage.unknown";
  return (
    <Card>
      <h2 className={styles.cardTitle}>
        <span aria-hidden="true" className={styles.icon}>{ICONS.storage}</span>
        {t("backup.storage.title")}
      </h2>
      <p className={styles.text}>{t(text)}</p>
      {persisted !== true && (
        <Button variant="secondary" block busy={asking} busyLabel={t("backup.storage.requesting")} onClick={() => void ask()}>{t("backup.storage.request")}</Button>
      )}
    </Card>
  );
}
