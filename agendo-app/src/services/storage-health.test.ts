/* Tests de la santé du stockage : quota, stockage persistant, rappel d'export */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BACKUP_REMINDER_DAYS,
  browserStorage,
  checkStorageHealth,
  isBackupReminderDue,
  requestPersistentStorage,
  roomForImport,
  type StorageLike,
} from "./storage-health";

const MB = 1024 * 1024;
const storage = (o: Partial<StorageLike>): StorageLike => o;
const estimate = (usage?: number, quota?: number) => () => Promise.resolve({ ...(usage === undefined ? {} : { usage }), ...(quota === undefined ? {} : { quota }) });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("checkStorageHealth", () => {
  it("niveaux : ok, avertissement (80 %), critique (95 %)", async () => {
    expect(await checkStorageHealth(storage({ estimate: estimate(10 * MB, 100 * MB), persisted: () => Promise.resolve(true) }))).toEqual({
      persisted: true,
      usage: 10 * MB,
      quota: 100 * MB,
      ratio: 0.1,
      level: "ok",
    });
    expect((await checkStorageHealth(storage({ estimate: estimate(80, 100) }))).level).toBe("warning");
    expect((await checkStorageHealth(storage({ estimate: estimate(95, 100) }))).level).toBe("critical");
    expect((await checkStorageHealth(storage({ estimate: estimate(100, 100) }))).level).toBe("critical");
  });
  it("API absente, partielle ou en erreur : « inconnu », jamais d'erreur", async () => {
    expect(await checkStorageHealth(undefined)).toEqual({ persisted: "unknown", level: "unknown" });
    expect(await checkStorageHealth(storage({}))).toEqual({ persisted: "unknown", level: "unknown" });
    expect(await checkStorageHealth(storage({ estimate: estimate(5), persisted: () => Promise.resolve(false) }))).toEqual({ persisted: false, usage: 5, level: "unknown" });
    expect(await checkStorageHealth(storage({ estimate: estimate(undefined, 100) }))).toEqual({ persisted: "unknown", quota: 100, level: "unknown" });
    expect(await checkStorageHealth(storage({ estimate: estimate(0, 0) }))).toMatchObject({ level: "unknown" });
    const failing = storage({ estimate: () => Promise.reject(new Error("refus")), persisted: () => Promise.reject(new Error("refus")) });
    expect(await checkStorageHealth(failing)).toEqual({ persisted: "unknown", level: "unknown" });
  });
  it("par défaut : navigator.storage du navigateur", async () => {
    vi.stubGlobal("navigator", { storage: { estimate: estimate(1, 10), persisted: () => Promise.resolve(true) } });
    expect(browserStorage()).toBeDefined();
    expect(await checkStorageHealth()).toMatchObject({ persisted: true, level: "ok" });
    vi.stubGlobal("navigator", undefined);
    expect(browserStorage()).toBeUndefined();
    expect(await requestPersistentStorage()).toBe("unsupported");
  });
});

describe("requestPersistentStorage", () => {
  it("accordé, déjà accordé, refusé, non pris en charge", async () => {
    expect(await requestPersistentStorage(storage({ persist: () => Promise.resolve(true), persisted: () => Promise.resolve(false) }))).toBe("granted");
    expect(await requestPersistentStorage(storage({ persist: () => Promise.resolve(true) }))).toBe("granted");
    const persist = vi.fn(() => Promise.resolve(true));
    expect(await requestPersistentStorage(storage({ persist, persisted: () => Promise.resolve(true) }))).toBe("alreadyPersisted");
    expect(persist).not.toHaveBeenCalled();
    expect(await requestPersistentStorage(storage({ persist: () => Promise.resolve(false) }))).toBe("denied");
    expect(await requestPersistentStorage(storage({ persist: () => Promise.reject(new Error("refus")) }))).toBe("denied");
    expect(await requestPersistentStorage(storage({ persisted: () => Promise.resolve(false) }))).toBe("unsupported");
  });
});

describe("roomForImport", () => {
  it("place pour la copie de sécurité ET les nouvelles données", () => {
    const health = { persisted: true, usage: 50, quota: 100, level: "ok" } as const;
    expect(roomForImport(health, 20, 30)).toBe("ok");
    expect(roomForImport(health, 21, 30)).toBe("insufficient");
    expect(roomForImport({ persisted: "unknown", level: "unknown" }, 1, 1)).toBe("unknown");
    expect(roomForImport({ persisted: "unknown", usage: 1, level: "unknown" }, 1, 1)).toBe("unknown");
  });
});

describe("isBackupReminderDue", () => {
  const now = new Date("2026-12-03T12:00:00.000Z");
  it("jamais sans données ; dès qu'il y a des données sans export ; après 30 jours", () => {
    expect(isBackupReminderDue(undefined, false, now)).toBe(false);
    expect(isBackupReminderDue(undefined, true, now)).toBe(true);
    expect(isBackupReminderDue("2026-11-04T12:00:01.000Z", true, now)).toBe(false);
    expect(isBackupReminderDue("2026-11-03T12:00:00.000Z", true, now)).toBe(true);
    expect(BACKUP_REMINDER_DAYS).toBe(30);
  });
});
