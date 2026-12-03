/* =========================================================
   Sauvegarde dans l'interface : actions (étape 3.2)

   L'écriture passe TOUJOURS par la base (src/db/backup.ts) :
   - une restauration = UNE transaction : copie de sécurité des données
     actuelles, puis remplacement complet ; au moindre problème
     (fichier refusé, place insuffisante, erreur), rien ne change ;
   - annuler = remettre cette copie (elle-même précédée d'une copie).
   Un fichier refusé (abîmé, incomplet, incompatible, trop récent…) est
   arrêté AVANT toute écriture, avec un message clair.
   ========================================================= */
import type { ReadyDatabase } from "../../db/open";
import type { BackupFile } from "../../domain/schemas/backup";
import type { Timestamp } from "../../domain/schemas/common";
import type { StudentProfile } from "../../domain/schemas/student";
import { localDateOf } from "../../domain/dates";
import {
  backupFileName,
  exportWarnings,
  importWarnings,
  parseErrorMessage,
  previewBackup,
  readBackupFile,
  serializeBackup,
  type BackupPreview,
  type BackupWarning,
  type ParseResult,
} from "../../services/backup";
import { checkStorageHealth, roomForImport, type StorageLike } from "../../services/storage-health";
import { settingsInputOf } from "../setup/save";

type BackupDb = Pick<ReadyDatabase, "exportBackup" | "importBackup" | "restoreSnapshot" | "repositories">;

export interface ExportedFile {
  fileName: string;
  text: string;
  exportedAt: Timestamp;
  warnings: BackupWarning[];
}

/**
 * Prépare le fichier d'export (lecture seule). Le fichier indique lui-même
 * qu'il est une sauvegarde de cet instant (lastBackupAt) : restauré plus
 * tard, il ne déclenche pas aussitôt le rappel d'export.
 */
export async function exportData(db: Pick<BackupDb, "exportBackup">): Promise<ExportedFile> {
  const result = await db.exportBackup();
  const { backup } = result;
  const settings = backup.content.settings;
  const stamped: BackupFile = settings === undefined ? backup : { ...backup, content: { ...backup.content, settings: { ...settings, lastBackupAt: backup.exportedAt } } };
  const file = serializeBackup(stamped);
  return {
    fileName: backupFileName(localDateOf(new Date(backup.exportedAt))),
    text: file.text,
    exportedAt: backup.exportedAt,
    warnings: exportWarnings(result, file),
  };
}

/** Note la date du dernier export dans les réglages (le reste des réglages est gardé). */
export async function markExported(db: Pick<BackupDb, "repositories">, exportedAt: Timestamp): Promise<void> {
  const settings = await db.repositories.settings.get();
  await db.repositories.settings.save({ ...settingsInputOf(settings), lastBackupAt: exportedAt });
}

/** Fichier lu, contrôlé, prêt à être restauré (rien n'est encore écrit). */
export interface PreparedRestore {
  fileName: string;
  parsed: Extract<ParseResult, { ok: true }>;
  preview: BackupPreview;
  warnings: BackupWarning[];
  room: "ok" | "insufficient" | "unknown";
  /** Profil contenu dans le fichier (prénom, école), s'il y en a un. */
  profile: StudentProfile | undefined;
}

export type PrepareResult = { ok: true; prepared: PreparedRestore } | { ok: false; message: string };

/** Lit et contrôle le fichier choisi, puis calcule l'aperçu. N'écrit rien. */
export async function prepareRestore(db: Pick<BackupDb, "exportBackup">, file: File, storage?: StorageLike): Promise<PrepareResult> {
  const parsed = await readBackupFile(file);
  if (!parsed.ok) return { ok: false, message: parseErrorMessage(parsed.error) };
  const current = await db.exportBackup();
  const preview = previewBackup(parsed, current.backup.content);
  const health = await checkStorageHealth(storage);
  return {
    ok: true,
    prepared: {
      fileName: file.name,
      parsed,
      preview,
      warnings: importWarnings(preview),
      room: roomForImport(health, file.size, serializeBackup(current.backup).bytes),
      profile: parsed.backup.content.profile.find((p) => p.deletedAt === undefined),
    },
  };
}

/**
 * Restaure le fichier préparé : copie de sécurité puis remplacement, en UNE
 * transaction. Des incohérences ne sont acceptées qu'avec l'accord explicite
 * de l'élève, pour le nombre exact affiché dans l'aperçu.
 * Renvoie l'identifiant de la copie de sécurité (pour annuler).
 */
export async function restoreFromFile(db: Pick<BackupDb, "importBackup">, prepared: PreparedRestore, acknowledged: boolean): Promise<string> {
  const count = prepared.parsed.integrityIssues.length;
  const options = acknowledged && count > 0 ? { allowIntegrityIssues: { acknowledgedCount: count } } : {};
  const result = await db.importBackup(prepared.parsed.backup.content, options);
  return result.snapshotId;
}

/** Remet une copie de sécurité (annuler une restauration). Renvoie la copie des données remplacées. */
export async function restoreCopy(db: Pick<BackupDb, "restoreSnapshot">, snapshotId: string): Promise<string> {
  return (await db.restoreSnapshot(snapshotId)).snapshotId;
}
