/* =========================================================
   Outils de test de la base locale

   Chaque test reçoit sa propre fabrique IndexedDB (fake-indexeddb) :
   aucune donnée ne passe d'un test à l'autre. Réutiliser la même
   fabrique permet de « fermer l'app et la rouvrir » (persistance).
   ========================================================= */
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { expect } from "vitest";
import { COLLECTION_NAMES, type Dataset } from "../../src/domain/dataset";
import { openAgendoDatabase, type OpenOptions, type ReadyDatabase, type RescueMode } from "../../src/db/open";
import type { AgendoDatabase } from "../../src/db/database";
import { SYNC_KEYS } from "../../src/db/repositories/base";

/** Horloge de test, réglable. */
export function testClock(start = "2026-09-01T08:00:00.000Z") {
  let time = Date.parse(start);
  return {
    now: () => new Date(time),
    set: (iso: string) => {
      time = Date.parse(iso);
    },
    advance: (ms: number) => {
      time += ms;
    },
  };
}

export interface TestEnv {
  factory: IDBFactory;
  clock: ReturnType<typeof testClock>;
  options: OpenOptions;
}

export function testEnv(extra: Partial<OpenOptions> = {}): TestEnv {
  const factory = new IDBFactory();
  const clock = testClock();
  return { factory, clock, options: { name: "agendo-test", indexedDB: factory, IDBKeyRange, now: clock.now, ...extra } };
}

/** Ouvre la base et vérifie qu'elle est prête. */
export async function openReady(env: TestEnv, extra: Partial<OpenOptions> = {}): Promise<ReadyDatabase> {
  const result = await openAgendoDatabase({ ...env.options, ...extra });
  if (result.status !== "ready") throw new Error(`base non prête : ${result.reason} ${result.message}`);
  return result;
}

/** Ouvre la base et vérifie qu'elle est en mode secours. */
export async function openRescue(env: TestEnv, extra: Partial<OpenOptions> = {}): Promise<RescueMode> {
  const result = await openAgendoDatabase({ ...env.options, ...extra });
  expect(result.status).toBe("rescue");
  return result as RescueMode;
}

/** Retire les champs de suivi d'un enregistrement de test (pour create()). */
export function draftOf<T extends object>(record: T): Omit<T, (typeof SYNC_KEYS)[number]> {
  const copy = { ...record } as Record<string, unknown>;
  for (const key of SYNC_KEYS) Reflect.deleteProperty(copy, key);
  return copy as Omit<T, (typeof SYNC_KEYS)[number]>;
}

/** Écrit un jeu de données directement dans les tables (comme des données déjà présentes). */
export async function seed(db: AgendoDatabase, data: Dataset): Promise<void> {
  await db.transaction("rw", db.tables, async () => {
    for (const name of COLLECTION_NAMES) await db.table(name).bulkPut(data[name] as never[]);
    if (data.profile !== undefined) await db.profile.put(data.profile as never);
    if (data.settings !== undefined) await db.settings.put({ key: "current", value: data.settings });
  });
}
