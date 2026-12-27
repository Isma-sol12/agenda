/* =========================================================
   Mode secours : lecture brute et réinitialisation

   Utilisé quand la base ne peut pas être ouverte normalement (abîmée,
   version plus récente que l'app, migration échouée). Ces fonctions
   n'utilisent PAS Dexie ni les schémas : elles lisent IndexedDB
   directement, magasin par magasin, pour sauver tout ce qui peut l'être.
   ========================================================= */

import { messageOf } from "./errors";

export interface RawExport {
  format: "agendo-raw-export";
  databaseName: string;
  /** Version IndexedDB réelle (Dexie multiplie ses numéros de version par 10). */
  idbVersion: number;
  exportedAt: string;
  /** Contenu de chaque magasin, ou l'erreur rencontrée en le lisant. */
  stores: Record<string, { keys: unknown[]; values: unknown[] } | { error: string }>;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Erreur IndexedDB"));
  });
}

/** Ouvre la base existante sans la créer ni la migrer ; undefined si elle n'existe pas. */
function openExisting(factory: IDBFactory, name: string): Promise<IDBDatabase | undefined> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name);
    let created = false;
    // Base inexistante : on annule sa création (rien ne doit être écrit en mode secours)
    req.onupgradeneeded = () => {
      created = true;
      (req.transaction as IDBTransaction).abort(); // toujours présente pendant onupgradeneeded
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => (created ? resolve(undefined) : reject(req.error ?? new Error("Ouverture impossible")));
  });
}

/** Lit tout le contenu brut de la base, sans rien modifier. */
export async function exportRawDatabase(factory: IDBFactory, name: string, now: () => Date = () => new Date()): Promise<RawExport | undefined> {
  const db = await openExisting(factory, name);
  if (db === undefined) return undefined;
  try {
    const stores: RawExport["stores"] = {};
    for (const storeName of Array.from(db.objectStoreNames)) {
      try {
        const store = db.transaction(storeName, "readonly").objectStore(storeName);
        const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
        stores[storeName] = { keys, values };
      } catch (error) {
        // Un magasin illisible n'empêche pas de sauver les autres
        stores[storeName] = { error: messageOf(error) };
      }
    }
    return { format: "agendo-raw-export", databaseName: name, idbVersion: db.version, exportedAt: now().toISOString(), stores };
  } finally {
    db.close();
  }
}

/** Efface toute la base. Refusé si une autre fenêtre de l'app la garde ouverte. */
export function deleteDatabase(factory: IDBFactory, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = factory.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error("Effacement impossible"));
    // Une autre fenêtre garde la base ouverte : l'effacement attend sa fermeture
    req.onblocked = () => reject(new Error("Base ouverte dans une autre fenêtre de l'app : l'effacement aura lieu dès sa fermeture"));
  });
}
