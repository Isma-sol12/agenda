/* =========================================================
   Sauvegarde dans l'interface : logique pure (étape 3.2)

   - Tableau de l'aperçu : ce que contient le fichier, ce qui est sur
     l'appareil (éléments actifs ; la corbeille est comptée à part).
   - Rappel d'export : 30 jours après le dernier export ; sans export,
     30 jours après la fin du premier lancement (jamais dès le premier
     jour) ; jamais sans données.
   - Messages d'erreur : chaque refus dit que rien n'a été modifié.
   ========================================================= */
import { RepositoryError } from "../../db/errors";
import type { ContentCounts, SyncedCollection } from "../../domain/backup";
import { COLLECTION_NAMES, type Dataset } from "../../domain/dataset";
import { formatDisplayInstant } from "../../domain/display-date";
import type { Settings } from "../../domain/schemas/settings";
import type { StudentProfile } from "../../domain/schemas/student";
import { isLive, type SyncFields } from "../../domain/schemas/sync";
import { t, type TranslationKey } from "../../i18n";
import { isBackupReminderDue } from "../../services/storage-health";

/** Lignes de l'aperçu, dans l'ordre d'importance pour l'élève. */
export const PREVIEW_KINDS = ["subjects", "years", "periods", "courses", "homework", "assessments", "grades", "holidays", "teachers", "goals"] as const;
/** Éléments techniques regroupés sur une ligne (exceptions de l'horaire, grilles horaires). */
const OTHER_KINDS = ["courseExceptions", "lessonSlotSets"] as const satisfies readonly SyncedCollection[];
/** Collections résumées sur une copie de sécurité. */
const SUMMARY_KINDS = ["subjects", "periods", "courses", "homework", "grades"] as const;

export interface PreviewRow {
  key: string;
  label: string;
  incoming: number;
  current: number;
}

/** Lignes du tableau « Ce qui va changer » (éléments actifs). */
export function previewRows(incoming: ContentCounts, current: ContentCounts): PreviewRow[] {
  const rows: PreviewRow[] = PREVIEW_KINDS.map((kind) => ({
    key: kind,
    label: t(`backup.kind.${kind}`),
    incoming: incoming[kind].live,
    current: current[kind].live,
  }));
  const sum = (counts: ContentCounts) => OTHER_KINDS.reduce((total, kind) => total + counts[kind].live, 0);
  rows.push({ key: "other", label: t("backup.kind.other"), incoming: sum(incoming), current: sum(current) });
  return rows;
}

/** Éléments dans la corbeille (supprimés, encore restaurables). */
export function trashCount(counts: ContentCounts): number {
  return Object.values(counts).reduce((total, c) => total + c.deleted, 0);
}

/** Résumé court d'une copie : « 4 matière(s) · 12 note(s) ». */
export function countsSummary(counts: ContentCounts): string {
  const parts = SUMMARY_KINDS.filter((kind) => counts[kind].live > 0).map((kind) => t(`backup.count.${kind}`, { count: counts[kind].live }));
  return parts.length === 0 ? t("backup.counts.none") : parts.join(" · ");
}

/** « 03.12.2026 à 09:05 » (heure de l'appareil). */
export function formatWhen(timestamp: string): string {
  return t("common.dateTime", formatDisplayInstant(timestamp));
}

/** Des données de l'élève existent-elles (hors profil et réglages) ? */
export function hasStudentData(data: Dataset): boolean {
  return COLLECTION_NAMES.some((name) => (data[name] as SyncFields[]).some(isLive));
}

/** Date de départ du rappel : dernier export, sinon fin du premier lancement. */
export function reminderReference(settings: Settings | undefined, profile: StudentProfile | undefined): string | undefined {
  return settings?.lastBackupAt ?? profile?.onboardingDoneAt ?? profile?.createdAt;
}

/** Rappel d'export à afficher ? */
export function isReminderDue(data: Dataset, now: Date): boolean {
  return isBackupReminderDue(reminderReference(data.settings, data.profile), hasStudentData(data), now);
}

/** Message clair après l'échec d'une restauration (fichier ou copie) : rien n'a été modifié. */
export function restoreErrorMessage(error: unknown): string {
  const keys: Partial<Record<string, TranslationKey>> = {
    storageFull: "backup.restore.errorStorageFull",
    integrity: "backup.restore.errorIntegrity",
    notFound: "backup.restore.errorNotFound",
    incompatible: "backup.restore.errorIncompatible",
  };
  const key = error instanceof RepositoryError ? keys[error.code] : undefined;
  return t(key ?? "backup.restore.error");
}
