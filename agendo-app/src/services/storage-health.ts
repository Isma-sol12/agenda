/* =========================================================
   Santé du stockage : place utilisée, stockage persistant, rappel d'export

   Aucune de ces fonctions ne lève d'erreur : un navigateur qui ne
   fournit pas l'API (ou la refuse) donne « inconnu », jamais un plantage.
   Le stockage persistant réduit le risque que le navigateur efface les
   données (iOS : après 7 jours sans utilisation dans Safari) ; il ne
   remplace pas l'export, que l'app rappelle après 30 jours.
   ========================================================= */

/** Partie de navigator.storage utilisée ici (injectable dans les tests). */
export interface StorageLike {
  estimate?: () => Promise<{ usage?: number; quota?: number }>;
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}

export const WARNING_RATIO = 0.8;
export const CRITICAL_RATIO = 0.95;
export const BACKUP_REMINDER_DAYS = 30;
const DAY_MS = 86_400_000;

/** navigator.storage du navigateur, s'il existe. */
export function browserStorage(): StorageLike | undefined {
  return (globalThis as { navigator?: { storage?: StorageLike } }).navigator?.storage;
}

export interface StorageHealth {
  persisted: boolean | "unknown";
  usage?: number;
  quota?: number;
  /** Part du quota utilisée (0 à 1). */
  ratio?: number;
  level: "ok" | "warning" | "critical" | "unknown";
}

async function safely<T>(fn: (() => Promise<T>) | undefined): Promise<T | undefined> {
  if (fn === undefined) return undefined;
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

export async function checkStorageHealth(storage: StorageLike | undefined = browserStorage()): Promise<StorageHealth> {
  const persisted = await safely(storage?.persisted?.bind(storage));
  const estimate = await safely(storage?.estimate?.bind(storage));
  const health: StorageHealth = { persisted: persisted ?? "unknown", level: "unknown" };
  const { usage, quota } = estimate ?? {};
  if (usage !== undefined) health.usage = usage;
  if (quota !== undefined) health.quota = quota;
  if (usage !== undefined && quota !== undefined && quota > 0) {
    health.ratio = usage / quota;
    health.level = health.ratio >= CRITICAL_RATIO ? "critical" : health.ratio >= WARNING_RATIO ? "warning" : "ok";
  }
  return health;
}

export type PersistResult = "granted" | "alreadyPersisted" | "denied" | "unsupported";

/** Demande le stockage persistant (après l'onboarding). */
export async function requestPersistentStorage(storage: StorageLike | undefined = browserStorage()): Promise<PersistResult> {
  if (storage?.persist === undefined) return "unsupported";
  if ((await safely(storage.persisted?.bind(storage))) === true) return "alreadyPersisted";
  const granted = await safely(storage.persist.bind(storage));
  return granted === true ? "granted" : "denied";
}

/**
 * Place suffisante pour un import ? Il faut garder la copie de sécurité ET
 * écrire les nouvelles données. Prudent : sans estimation, « unknown »
 * (l'import reste sûr : un quota atteint annule tout, rien n'est perdu).
 */
export function roomForImport(health: StorageHealth, incomingBytes: number, currentBytes: number): "ok" | "insufficient" | "unknown" {
  if (health.usage === undefined || health.quota === undefined) return "unknown";
  return health.usage + incomingBytes + currentBytes <= health.quota ? "ok" : "insufficient";
}

/** Rappel d'export : jamais sans données ; sinon si aucun export, ou le dernier date de 30 jours ou plus. */
export function isBackupReminderDue(lastBackupAt: string | undefined, hasData: boolean, now: Date): boolean {
  if (!hasData) return false;
  if (lastBackupAt === undefined) return true;
  return now.getTime() - Date.parse(lastBackupAt) >= BACKUP_REMINDER_DAYS * DAY_MS;
}
