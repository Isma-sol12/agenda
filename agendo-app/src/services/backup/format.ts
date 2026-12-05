/* =========================================================
   Lecture d'un fichier de sauvegarde (aucune écriture ici)

   Déroulé (docs/architecture.md §6.3) :
   1. taille maximale (5 Mo), vérifiée AVANT de lire le fichier ;
   2. JSON.parse dans un try (jamais d'eval) ;
   3. détection du format : sauvegarde Agendo, export brut du mode
      secours, ancienne application, ou inconnu (refusé) ;
   4. migrations de format, puis validation Zod complète ;
   5. contrôle des doublons (bloquants) et des incohérences (signalées).
   Le résultat ne lève jamais d'erreur : chaque refus a un code stable.
   ========================================================= */
import type { z } from "zod";
import { checkBackupContent, type BlockingIssue } from "../../domain/backup";
import type { IntegrityIssue } from "../../domain/relations";
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, BackupFileSchema, type BackupFile } from "../../domain/schemas/backup";
import type { LocalDate } from "../../domain/schemas/common";

/** Taille maximale d'un fichier importé. */
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
/** Nombre maximal de problèmes de validation rendus (un fichier piégé peut en produire des milliers). */
export const MAX_REPORTED_ISSUES = 20;

/** Migration d'un format n vers n + 1 (données brutes, validées ensuite). */
export type FormatMigration = (raw: Record<string, unknown>) => Record<string, unknown>;

/** Une migration refuse un fichier qui ne respecte pas SA version (ex. champ apparu plus tard). */
export class FormatMigrationError extends Error {
  constructor(readonly issues: Array<{ path: string; message: string }>) {
    super("fichier non conforme à sa version");
  }
}

const recordsOf = (value: unknown): Array<Record<string, unknown>> => (Array.isArray(value) ? value.filter(isRecord) : []);

/**
 * 1 → 2 : rien à transformer (les champs du format 2 sont facultatifs),
 * mais un fichier qui se dit « 1 » ne peut pas contenir un champ du format 2.
 */
export function migrateFormat1To2(raw: Record<string, unknown>): Record<string, unknown> {
  const content = isRecord(raw["content"]) ? raw["content"] : {};
  const issues: Array<{ path: string; message: string }> = [];
  recordsOf(content["courseExceptions"]).forEach((e, i) => {
    if ("newDate" in e) issues.push({ path: `content.courseExceptions.${String(i)}.newDate`, message: "champ du format 2 dans un fichier de format 1" });
  });
  if (isRecord(content["settings"]) && "weekLetterCorrections" in content["settings"]) {
    issues.push({ path: "content.settings.weekLetterCorrections", message: "champ du format 2 dans un fichier de format 1" });
  }
  if (issues.length > 0) throw new FormatMigrationError(issues);
  return raw;
}

/** Migrations publiées, par version de départ. */
export const FORMAT_MIGRATIONS: Readonly<Record<number, FormatMigration>> = { 1: migrateFormat1To2 };

export type ParseError =
  | { code: "tooLarge"; bytes: number; max: number }
  | { code: "empty" }
  | { code: "unreadable"; message: string }
  | { code: "invalidJson"; message: string }
  | { code: "unknownFormat" }
  /** Sauvegarde de l'ancienne application « agenda-chavanne » : import prévu dans une étape ultérieure. */
  | { code: "legacyApp" }
  /** Export brut du mode secours : à garder ou transmettre, pas importable tel quel. */
  | { code: "rawExport" }
  | { code: "newerFormat"; formatVersion: number }
  | { code: "invalidFormatVersion" }
  | { code: "migrationMissing"; from: number }
  | { code: "invalidContent"; issues: Array<{ path: string; message: string }>; total: number }
  | { code: "duplicateIds"; issues: BlockingIssue[] };

export type ParseResult =
  | {
      ok: true;
      backup: BackupFile;
      /** Incohérences du contenu : l'import les refuse, sauf accord explicite. */
      integrityIssues: IntegrityIssue[];
      /** Version de format du fichier lu (avant migration éventuelle). */
      sourceFormatVersion: number;
    }
  | { ok: false; error: ParseError };

const fail = (error: ParseError): ParseResult => ({ ok: false, error });

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function describe(issues: z.core.$ZodIssue[]): Array<{ path: string; message: string }> {
  return issues.slice(0, MAX_REPORTED_ISSUES).map((i) => ({ path: i.path.map(String).join(".") || "(racine)", message: i.message }));
}

/** Fait passer un fichier ancien par les migrations successives. */
export function migrateFormat(
  raw: Record<string, unknown>,
  migrations: Readonly<Record<number, FormatMigration>> = FORMAT_MIGRATIONS,
  current: number = BACKUP_FORMAT_VERSION,
): { ok: true; value: Record<string, unknown>; from: number } | { ok: false; error: ParseError } {
  const version = raw["formatVersion"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return { ok: false, error: { code: "invalidFormatVersion" } };
  if (version > current) return { ok: false, error: { code: "newerFormat", formatVersion: version } };
  let value = raw;
  for (let v = version; v < current; v++) {
    const migration = migrations[v];
    if (migration === undefined) return { ok: false, error: { code: "migrationMissing", from: v } };
    try {
      value = { ...migration(value), formatVersion: v + 1 };
    } catch (error) {
      if (!(error instanceof FormatMigrationError)) throw error;
      return { ok: false, error: { code: "invalidContent", issues: error.issues.slice(0, MAX_REPORTED_ISSUES), total: error.issues.length } };
    }
  }
  return { ok: true, value, from: version };
}

/** Analyse le texte d'un fichier de sauvegarde. */
export function parseBackupText(text: string, migrations: Readonly<Record<number, FormatMigration>> = FORMAT_MIGRATIONS): ParseResult {
  const bytes = byteLength(text);
  if (bytes > MAX_BACKUP_BYTES) return fail({ code: "tooLarge", bytes, max: MAX_BACKUP_BYTES });
  if (text.trim() === "") return fail({ code: "empty" });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return fail({ code: "invalidJson", message: messageOf(error) });
  }
  if (!isRecord(raw)) return fail({ code: "unknownFormat" });
  if (raw["format"] === "agendo-raw-export") return fail({ code: "rawExport" });
  if (raw["application"] === "agenda-chavanne") return fail({ code: "legacyApp" });
  if (raw["format"] !== BACKUP_FORMAT) return fail({ code: "unknownFormat" });

  const migrated = migrateFormat(raw, migrations);
  if (!migrated.ok) return fail(migrated.error);
  const parsed = BackupFileSchema.safeParse(migrated.value);
  if (!parsed.success) return fail({ code: "invalidContent", issues: describe(parsed.error.issues), total: parsed.error.issues.length });
  const backup = parsed.data as BackupFile;
  const check = checkBackupContent(backup.content);
  if (check.blocking.length > 0) return fail({ code: "duplicateIds", issues: check.blocking.slice(0, MAX_REPORTED_ISSUES) });
  return {
    ok: true,
    backup,
    integrityIssues: check.integrityIssues,
    sourceFormatVersion: migrated.from,
  };
}

/** Texte d'un fichier : Blob.text(), ou FileReader pour les navigateurs qui ne l'ont pas. */
function readText(file: Blob): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("lecture impossible"));
    reader.readAsText(file);
  });
}

/** Lit un fichier choisi par l'élève. Un fichier trop gros est refusé SANS être lu. */
export async function readBackupFile(file: Blob): Promise<ParseResult> {
  if (file.size > MAX_BACKUP_BYTES) return fail({ code: "tooLarge", bytes: file.size, max: MAX_BACKUP_BYTES });
  let text: string;
  try {
    text = await readText(file);
  } catch (error) {
    return fail({ code: "unreadable", message: messageOf(error) });
  }
  return parseBackupText(text);
}

export interface SerializedBackup {
  text: string;
  bytes: number;
  /** Fichier plus gros que la limite d'import : il est quand même produit (jamais de perte), l'interface prévient. */
  exceedsImportLimit: boolean;
}

/** Texte du fichier exporté. */
export function serializeBackup(backup: BackupFile): SerializedBackup {
  const text = JSON.stringify(backup);
  const bytes = byteLength(text);
  return { text, bytes, exceedsImportLimit: bytes > MAX_BACKUP_BYTES };
}

/** Nom du fichier : agendo-AAAA-MM-JJ.json (date locale de l'export). */
export function backupFileName(date: LocalDate): string {
  return `agendo-${date}.json`;
}
