/* Cas limites : erreurs IndexedDB, valeurs par défaut, comparaisons */
import { IDBObjectStore } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { openReady, openRescue, testEnv } from "../../tests/fixtures/db";
import { make } from "../../tests/fixtures/domain";
import { systemNow } from "./context";
import { AgendoDatabase } from "./database";
import { toRepositoryError } from "./errors";
import { MIGRATIONS, MigrationError } from "./migrations";
import { classify, openAgendoDatabase } from "./open";
import { compareText } from "./repositories/base";
import { deleteDatabase, exportRawDatabase } from "./rescue";
import type { Timestamp } from "../domain/schemas/common";

/** Fausse requête IndexedDB qui échoue (avec ou sans objet d'erreur). */
function failingRequest(error: DOMException | null) {
  const req: { error: DOMException | null; onerror?: () => void; onsuccess?: () => void; onblocked?: () => void; onupgradeneeded?: () => void } = { error };
  setTimeout(() => req.onerror?.(), 0);
  return req;
}
const dom = (message: string) => new DOMException(message, "UnknownError");

describe("erreurs IndexedDB en lecture brute et en effacement", () => {
  it("ouverture refusée, avec ou sans détail", async () => {
    const f1 = { open: () => failingRequest(dom("refus")) } as unknown as IDBFactory;
    await expect(exportRawDatabase(f1, "x")).rejects.toThrow("refus");
    const f2 = { open: () => failingRequest(null) } as unknown as IDBFactory;
    await expect(exportRawDatabase(f2, "x")).rejects.toThrow("Ouverture impossible");
  });
  it("lecture d'un magasin qui échoue (requête en erreur, avec ou sans détail)", async () => {
    const env = testEnv();
    (await openReady(env)).close();
    const spy = vi
      .spyOn(IDBObjectStore.prototype, "getAll")
      .mockImplementationOnce(() => failingRequest(dom("lecture")) as never)
      .mockImplementationOnce(() => failingRequest(null) as never);
    const raw = await exportRawDatabase(env.factory, "agendo-test");
    spy.mockRestore();
    const errors = Object.values(raw?.stores ?? {}).filter((s) => "error" in s);
    expect(errors).toEqual([{ error: "lecture" }, { error: "Erreur IndexedDB" }]);
  });
  it("effacement qui échoue, avec ou sans détail", async () => {
    const f1 = { deleteDatabase: () => failingRequest(dom("verrou")) } as unknown as IDBFactory;
    await expect(deleteDatabase(f1, "x")).rejects.toThrow("verrou");
    const f2 = { deleteDatabase: () => failingRequest(null) } as unknown as IDBFactory;
    await expect(deleteDatabase(f2, "x")).rejects.toThrow("Effacement impossible");
  });
});

describe("valeurs par défaut", () => {
  it("base « agendo » par défaut, sans ouverture implicite", () => {
    const db = new AgendoDatabase();
    expect(db.name).toBe("agendo");
    expect(db.isOpen()).toBe(false);
  });
  it("ouverture sans options (pas d'IndexedDB dans l'environnement de test) : mode secours", async () => {
    expect(await openAgendoDatabase()).toMatchObject({ status: "rescue", reason: "unavailable" });
  });
});

describe("classement des erreurs d'ouverture", () => {
  it.each([
    [{ name: "VersionError" }, "newerVersion"],
    [{ name: "UpgradeError" }, "migrationFailed"],
    [{ name: "DatabaseClosedError", inner: new MigrationError("x") }, "migrationFailed"],
    [{ name: "OpenFailedError" }, "openFailed"],
    ["texte", "openFailed"],
  ])("%o → %s", (error, reason) => expect(classify(error)).toBe(reason));
  it("une valeur non standard levée par une migration est aussi une erreur de migration", async () => {
    const env = testEnv();
    (await openReady(env)).ctx.db.close();
    const rescue = await openRescue(env, {
      migrations: [
        ...MIGRATIONS,
        {
          version: 2,
          description: "x",
          stores: {},
          upgrade: () => Promise.reject(new Error("y")).catch(() => {
            throw 42; // valeur non standard, volontaire
          }),
        },
      ],
    });
    expect(rescue.reason).toBe("migrationFailed");
    expect(rescue.message).toContain("v2 : 42");
  });
});

describe("divers", () => {
  it("horloge de l'appareil", () => {
    expect(Math.abs(systemNow().getTime() - Date.now())).toBeLessThan(1000);
  });
  it("compareText", () => {
    expect([compareText("a", "b"), compareText("b", "a"), compareText("a", "a")]).toEqual([-1, 1, 0]);
  });
  it("toRepositoryError : objet sans nom", () => {
    expect(toRepositoryError({ message: "?" })).toMatchObject({ code: "storageError" });
  });
  it("un profil supprimé depuis longtemps est aussi effacé définitivement", async () => {
    const env = testEnv();
    const app = await openReady(env);
    const profile = make.profile({ deletedAt: "2026-08-21T08:00:00.000Z" });
    await app.ctx.db.profile.put(profile as never);
    env.clock.advance(60 * 86_400_000);
    expect(await app.purgeDeleted("2026-09-01T00:00:00.000Z" as Timestamp)).toEqual([expect.objectContaining({ collection: "profile", id: profile.id })]);
  });
});
