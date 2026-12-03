/* =========================================================
   Tables de la base locale et schémas Zod associés

   - Tables « synchronisables » : une par collection du domaine, plus
     le profil. Elles portent les champs de suivi (id, updatedAt, rev,
     updatedBy, deletedAt) et sont validées à chaque lecture/écriture.
   - Tables techniques : meta (identifiant d'appareil, horloge),
     settings (réglages de CET appareil), deletionLog (journal des
     suppressions), quarantine (données illisibles mises de côté),
     snapshots (copies avant migration).
   ========================================================= */
import type { z } from "zod";
import { COLLECTION_NAMES, type CollectionName } from "../domain/dataset";
import { COLLECTION_SCHEMAS, type DeletionLogEntryRecord } from "../domain/schemas/backup";
import { StudentProfileSchema } from "../domain/schemas/student";

export const DEFAULT_DB_NAME = "agendo";

/** Tables qui portent les champs de synchronisation. */
export type SyncedTableName = CollectionName | "profile";
export const SYNCED_TABLE_NAMES: readonly SyncedTableName[] = [...COLLECTION_NAMES, "profile"];

/** Schéma de validation de chaque table synchronisable. */
export const TABLE_SCHEMAS: Record<SyncedTableName, z.ZodType> = { ...COLLECTION_SCHEMAS, profile: StudentProfileSchema };

/** Enregistrement tel que stocké : validé seulement à la lecture. */
export type StoredRecord = Record<string, unknown> & { id: string };

/** Ligne de la table meta. */
export interface MetaRow {
  key: "deviceId" | "installedAt" | "clock";
  value: string;
}

/** Ligne unique des réglages (clé « current »). */
export interface SettingsRow {
  key: "current";
  value: unknown;
}

/** Entrée du journal des suppressions (schéma Zod partagé avec les sauvegardes). */
export type DeletionLogEntry = DeletionLogEntryRecord;

/** Donnée illisible mise de côté au démarrage (jamais effacée automatiquement). */
export interface QuarantineEntry {
  id: string;
  table: string;
  /** Contenu d'origine, tel quel. */
  raw: unknown;
  reason: string;
  at: string;
}

/** Copie complète des tables, prise avant une migration, un import ou une restauration. */
export interface SnapshotEntry {
  id: string;
  createdAt: string;
  /** Absent : copie prise avant une migration (copies antérieures au lot 2.7). */
  reason?: SnapshotReason;
  fromVersion: number;
  toVersion: number;
  tables: Record<string, unknown[]>;
}

export type SnapshotReason = "migration" | "beforeImport" | "beforeRestore";
