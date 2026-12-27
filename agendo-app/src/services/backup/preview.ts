/* =========================================================
   Aperçu avant import : ce que contient le fichier, ce qui sera remplacé
   ========================================================= */
import { countContent, type ContentCounts, type SyncedCollection } from "../../domain/backup";
import type { BackupContent, BackupFile } from "../../domain/schemas/backup";
import { SYNCED_COLLECTIONS } from "../../domain/schemas/backup";
import type { IntegrityIssue } from "../../domain/relations";

export interface BackupPreview {
  exportedAt: string;
  formatVersion: number;
  /** Version du fichier lu : différente de formatVersion si le fichier a été migré. */
  sourceFormatVersion: number;
  /** Éléments du fichier (actifs, et dans la corbeille). */
  incoming: ContentCounts;
  /** Éléments actuels, qui seront remplacés (une copie de sécurité est prise avant). */
  current: ContentCounts;
  hasProfile: boolean;
  hasSettings: boolean;
  /** Des données actuelles seront remplacées. */
  replacesData: boolean;
  /** Incohérences du fichier : l'import demande alors un accord explicite. */
  integrityIssues: IntegrityIssue[];
}

const total = (counts: ContentCounts) => SYNCED_COLLECTIONS.reduce((sum, name) => sum + counts[name].live + counts[name].deleted, 0);

export function previewBackup(
  parsed: { backup: BackupFile; integrityIssues: IntegrityIssue[]; sourceFormatVersion: number },
  currentContent: Pick<BackupContent, SyncedCollection>,
): BackupPreview {
  const { backup } = parsed;
  const current = countContent(currentContent);
  return {
    exportedAt: backup.exportedAt,
    formatVersion: backup.formatVersion,
    sourceFormatVersion: parsed.sourceFormatVersion,
    incoming: countContent(backup.content),
    current,
    hasProfile: backup.content.profile.some((p) => p.deletedAt === undefined),
    hasSettings: backup.content.settings !== undefined,
    replacesData: total(current) > 0,
    integrityIssues: parsed.integrityIssues,
  };
}
