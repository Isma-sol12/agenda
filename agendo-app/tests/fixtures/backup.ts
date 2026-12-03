/* Contenus de sauvegarde de test */
import type { Dataset } from "../../src/domain/dataset";
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, type BackupContent, type BackupFile } from "../../src/domain/schemas/backup";
import type { Timestamp } from "../../src/domain/schemas/common";
import { sampleDataset } from "./domain";

/** Contenu de sauvegarde à partir d'un jeu de données (sans journal). */
export function contentOf(data: Dataset): BackupContent {
  const { profile, settings, ...collections } = data;
  return { ...collections, profile: profile === undefined ? [] : [profile], ...(settings === undefined ? {} : { settings }), deletionLog: [] };
}

/** Fichier de sauvegarde complet autour d'un contenu. */
export function fileOf(content: BackupContent, exportedAt = "2026-12-01T09:00:00.000Z"): BackupFile {
  return { format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, exportedAt: exportedAt as Timestamp, content };
}

/** Sauvegarde du jeu de données d'exemple (cohérent). */
export function sampleBackup() {
  const sample = sampleDataset();
  return { ...sample, content: contentOf(sample.data), file: fileOf(contentOf(sample.data)) };
}
