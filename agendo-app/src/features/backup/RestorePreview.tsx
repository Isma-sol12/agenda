/* =========================================================
   Aperçu avant restauration (étape 3.2)

   L'élève voit, AVANT de confirmer : d'où vient le fichier (date
   d'export, prénom et école), ce qu'il contient et ce qui est sur
   l'appareil, la corbeille, la copie de sécurité automatique et les
   risques (place, incohérences). Des incohérences exigent de cocher
   un accord explicite. Pendant la restauration, la feuille ne se ferme
   pas ; en cas d'échec, le message dit que rien n'a été modifié.
   ========================================================= */
import { useId, useMemo, useRef, useState } from "react";
import { loadCatalog } from "../../profiles/catalog";
import { warningMessage } from "../../services/backup";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Sheet } from "../../ui/components/Sheet";
import { schoolSummary } from "../setup/SettingsPage";
import type { PreparedRestore } from "./actions";
import { formatWhen, previewRows, restoreErrorMessage, trashCount } from "./backup";
import styles from "./Backup.module.css";

interface Props {
  prepared: PreparedRestore;
  onCancel: () => void;
  /** Lance la restauration ; une erreur levée est affichée ici. */
  onConfirm: (acknowledged: boolean) => Promise<void>;
  /** Télécharge les données actuelles ; une erreur levée est affichée ici. */
  onDownloadCurrent: () => Promise<void>;
}

export function RestorePreview({ prepared, onCancel, onConfirm, onDownloadCurrent }: Props) {
  const id = useId();
  const catalog = useMemo(() => loadCatalog(), []);
  // Focus au début de l'aperçu : la feuille s'ouvre en haut (origine du fichier), pas sur un bouton du bas
  const top = useRef<HTMLUListElement>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { preview, profile, warnings, room } = prepared;
  const issues = preview.integrityIssues.length;
  const rows = previewRows(preview.incoming, preview.current);

  async function downloadCurrent() {
    setError(undefined);
    try {
      await onDownloadCurrent();
    } catch {
      setError(t("backup.export.error"));
    }
  }

  async function confirm() {
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm(acknowledged);
    } catch (e) {
      setError(restoreErrorMessage(e));
      setBusy(false);
    }
  }

  const owner = profile === undefined ? undefined : [profile.firstName, schoolSummary(catalog, profile).name].filter(Boolean).join(" · ");
  const format =
    preview.sourceFormatVersion === preview.formatVersion
      ? t("backup.preview.format", { version: preview.formatVersion })
      : t("backup.preview.formatMigrated", { from: preview.sourceFormatVersion, version: preview.formatVersion });

  return (
    <Sheet open title={t("backup.preview.title")} onClose={onCancel} dismissible={!busy} initialFocus={top}>
      <div className={styles.preview}>
        <ul ref={top} tabIndex={-1} className={styles.facts}>
          <li>{t("backup.preview.file", { name: prepared.fileName })}</li>
          <li>{t("backup.preview.exportedAt", { when: formatWhen(preview.exportedAt) })}</li>
          {owner !== undefined && <li>{t("backup.preview.owner", { who: owner })}</li>}
          <li>{format}</li>
        </ul>
        {owner === undefined && <p className={styles.warning}>{t("backup.preview.ownerUnknown")}</p>}

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption>{t("backup.preview.tableCaption")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("backup.preview.kind")}</th>
                <th scope="col">{t("backup.preview.incoming")}</th>
                <th scope="col">{t("backup.preview.current")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  <td>{row.incoming}</td>
                  <td>{row.current}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>{t("backup.preview.trash", { incoming: trashCount(preview.incoming), current: trashCount(preview.current) })}</p>

        <ul className={styles.warnings}>
          {warnings.map((w) => (
            <li key={w.code} className={styles.warning}>{warningMessage(w)}</li>
          ))}
          {!preview.replacesData && <li className={styles.info}>{t("backup.preview.empty")}</li>}
          {room === "insufficient" && <li className={styles.warning}>{t("backup.preview.room")}</li>}
          <li className={styles.info}>{t("backup.preview.safety")}</li>
          <li className={styles.info}>{t("backup.preview.atomic")}</li>
        </ul>

        {issues > 0 && (
          <label className={styles.check} htmlFor={`${id}-ack`}>
            <input id={`${id}-ack`} type="checkbox" checked={acknowledged} disabled={busy} onChange={(e) => setAcknowledged(e.target.checked)} />
            <span>{t("backup.preview.acknowledge", { count: issues })}</span>
          </label>
        )}

        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}

        <div className={styles.actions}>
          {preview.replacesData && (
            <Button variant="ghost" onClick={() => void downloadCurrent()} disabled={busy}>{t("backup.preview.downloadCurrent")}</Button>
          )}
          <Button variant="danger" block busy={busy} busyLabel={t("backup.preview.busy")} disabled={issues > 0 && !acknowledged} onClick={() => void confirm()}>
            {t("backup.preview.confirm")}
          </Button>
          <Button variant="secondary" block onClick={onCancel} disabled={busy}>{t("common.cancel")}</Button>
        </div>
      </div>
    </Sheet>
  );
}
