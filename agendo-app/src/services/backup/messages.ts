/* =========================================================
   Avertissements et refus : codes stables et messages clairs

   L'interface affichera ces messages (ils passeront par les fichiers
   de langues avec l'i18n ; les codes, eux, ne changeront pas).
   Aucun avertissement n'est bloquant à l'export : sauver passe avant tout.
   ========================================================= */
import type { IntegrityIssue } from "../../domain/relations";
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
      return "Ce fichier n'est pas chiffré : toute personne qui l'ouvre peut lire tes données. Garde-le en lieu sûr.";
    case "quarantinedNotIncluded":
      return `${String(warning.count)} élément(s) illisible(s) ne sont pas dans ce fichier. Ils restent sur l'appareil et dans l'export brut du mode secours.`;
    case "exportHasIntegrityIssues":
      return `Tes données contiennent ${String(warning.count)} incohérence(s). Ce fichier pourra être restauré, mais il faudra l'accepter explicitement.`;
    case "exceedsImportLimit":
      return `Ce fichier pèse ${mb(warning.bytes)} Mo : il ne pourra pas être réimporté dans cette version d'Agendo (limite : ${mb(warning.max)} Mo). Garde-le quand même : il contient toutes tes données.`;
    case "replacesData":
      return "Toutes les données actuelles de cet appareil seront remplacées. Une copie de sécurité est faite avant : tu pourras annuler.";
    case "integrityIssues":
      return `Ce fichier contient ${String(warning.count)} incohérence(s) (par exemple une note dont la matière n'existe plus). Elles seront importées telles quelles et signalées, sans correction automatique. Importer quand même ?`;
  }
}

/** Message clair pour chaque refus de fichier. Dans tous les cas, rien n'a été modifié. */
export function parseErrorMessage(error: ParseError): string {
  const unchanged = " Rien n'a été modifié.";
  switch (error.code) {
    case "tooLarge":
      return `Fichier trop volumineux (${mb(error.bytes)} Mo, maximum ${mb(error.max)} Mo).${unchanged}`;
    case "empty":
      return `Le fichier est vide.${unchanged}`;
    case "unreadable":
      return `Le fichier n'a pas pu être lu.${unchanged}`;
    case "invalidJson":
      return `Ce fichier est abîmé ou n'est pas une sauvegarde Agendo.${unchanged}`;
    case "unknownFormat":
      return `Ce fichier n'est pas une sauvegarde Agendo.${unchanged}`;
    case "legacyApp":
      return `Sauvegarde de l'ancienne application reconnue. Son import sera proposé dans une prochaine version d'Agendo : garde ce fichier.${unchanged}`;
    case "rawExport":
      return `C'est un export brut du mode secours : il sert à récupérer les données en cas de problème, il ne s'importe pas directement. Garde ce fichier.${unchanged}`;
    case "newerFormat":
      return `Cette sauvegarde vient d'une version plus récente d'Agendo. Mets l'application à jour, puis réessaie.${unchanged}`;
    case "invalidFormatVersion":
    case "migrationMissing":
      return `Version de sauvegarde non reconnue.${unchanged}`;
    case "invalidContent":
      return `Le fichier contient des données invalides (${String(error.total)} problème(s)).${unchanged}`;
    case "duplicateIds":
      return `Le fichier contient des éléments en double : l'importer ferait perdre des données.${unchanged}`;
  }
}
