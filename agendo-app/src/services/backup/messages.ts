/* =========================================================
   Avertissements et refus : codes stables et messages clairs

   Les textes sont dans les fichiers de langues (clés backup.*, depuis
   l'étape 3.2) ; les codes, eux, ne changent pas.
   Aucun avertissement n'est bloquant à l'export : sauver passe avant tout.
   ========================================================= */
import type { IntegrityIssue } from "../../domain/relations";
import { t } from "../../i18n";
import { MAX_BACKUP_BYTES, type ParseError, type SerializedBackup } from "./format";
import type { BackupPreview } from "./preview";

export type BackupWarning =
  /** Export : le fichier est en clair (lisible par qui l'ouvre). */
  | { code: "plainText" }
  /** Export : éléments illisibles absents du fichier (ils restent dans l'export brut). */
  | { code: "quarantinedNotIncluded"; count: number }
  /** Export : incohérences ; la restauration demandera un accord explicite. */
  | { code: "exportHasIntegrityIssues"; count: number }
  /** Export : fichier trop gros pour être réimporté dans cette version. */
  | { code: "exceedsImportLimit"; bytes: number; max: number }
  /** Import : les données actuelles seront remplacées (une copie de sécurité est prise avant). */
  | { code: "replacesData" }
  /** Import : incohérences ; l'import exige un accord explicite pour CE nombre. */
  | { code: "integrityIssues"; count: number };

/** Avertissements à afficher après un export. */
export function exportWarnings(result: { integrityIssues: readonly IntegrityIssue[]; quarantinedCount: number }, file: SerializedBackup): BackupWarning[] {
  const warnings: BackupWarning[] = [{ code: "plainText" }];
  if (result.quarantinedCount > 0) warnings.push({ code: "quarantinedNotIncluded", count: result.quarantinedCount });
  if (result.integrityIssues.length > 0) warnings.push({ code: "exportHasIntegrityIssues", count: result.integrityIssues.length });
  if (file.exceedsImportLimit) warnings.push({ code: "exceedsImportLimit", bytes: file.bytes, max: MAX_BACKUP_BYTES });
  return warnings;
}

/** Avertissements à afficher dans l'aperçu, avant de confirmer un import. */
export function importWarnings(preview: BackupPreview): BackupWarning[] {
  const warnings: BackupWarning[] = [];
  if (preview.replacesData) warnings.push({ code: "replacesData" });
  if (preview.integrityIssues.length > 0) warnings.push({ code: "integrityIssues", count: preview.integrityIssues.length });
  return warnings;
}

const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1).replace(".", ",");

export function warningMessage(warning: BackupWarning): string {
  switch (warning.code) {
    case "plainText":
    case "replacesData":
      return t(`backup.warning.${warning.code}`);
    case "quarantinedNotIncluded":
    case "exportHasIntegrityIssues":
    case "integrityIssues":
      return t(`backup.warning.${warning.code}`, { count: warning.count });
    case "exceedsImportLimit":
      return t("backup.warning.exceedsImportLimit", { size: mb(warning.bytes), max: mb(warning.max) });
  }
}

function refusal(error: ParseError): string {
  switch (error.code) {
    case "tooLarge":
      return t("backup.refused.tooLarge", { size: mb(error.bytes), max: mb(error.max) });
    case "empty":
    case "unreadable":
    case "invalidJson":
    case "unknownFormat":
    case "legacyApp":
    case "rawExport":
    case "newerFormat":
    case "duplicateIds":
      return t(`backup.refused.${error.code}`);
    case "invalidFormatVersion":
    case "migrationMissing":
      return t("backup.refused.unknownVersion");
    case "invalidContent":
      return t("backup.refused.invalidContent", { count: error.total });
  }
}

/** Message clair pour chaque refus de fichier. Dans tous les cas, rien n'a été modifié. */
export function parseErrorMessage(error: ParseError): string {
  return `${refusal(error)} ${t("backup.refused.unchanged")}`;
}
