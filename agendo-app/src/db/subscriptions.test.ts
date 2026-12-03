/* Abonnement aux changements : écritures validées, imbrication, échecs, autres onglets */
import { describe, expect, it, vi } from "vitest";
import { openReady, testEnv } from "../../tests/fixtures/db";
import { make } from "../../tests/fixtures/domain";
import { createChangeHub } from "./subscriptions";
import { draftOf } from "../../tests/fixtures/db";

describe("createChangeHub", () => {
  it("prévient chaque abonné ; désabonnement ; un abonné en erreur ne bloque pas les autres", () => {
    // Navigateur sans BroadcastChannel : seul cet onglet est prévenu
    vi.stubGlobal("BroadcastChannel", undefined);
    const hub = createChangeHub("x");
    vi.unstubAllGlobals();
    const a = vi.fn(() => {
      throw new Error("écran en panne");
    });
    const b = vi.fn();
    const stopB = hub.subscribe(b);
    hub.subscribe(a);
    hub.notify();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    stopB();
    hub.notify();
    expect(b).toHaveBeenCalledTimes(1);
    hub.close();
    hub.notify();
    expect(a).toHaveBeenCalledTimes(2);
  });
  it("autres onglets : message sans donnée, reçu par un autre hub de la même base", async () => {
    const first = createChangeHub("base-a");
    const second = createChangeHub("base-a");
    const other = createChangeHub("base-b");
    const received = vi.fn();
    const ignored = vi.fn();
    second.subscribe(received);
    other.subscribe(ignored);
    first.notify();
    await vi.waitFor(() => expect(received).toHaveBeenCalledTimes(1));
    expect(ignored).not.toHaveBeenCalled();
    first.close();
    second.close();
    other.close();
  });
  it("canal refusé, canal sans unref, envoi impossible : seul cet onglet est prévenu, sans erreur", () => {
    const Refused = function () {
      throw new Error("SecurityError");
    };
    const refused = createChangeHub("x", Refused as unknown as new (name: string) => BroadcastChannel);
    const listener = vi.fn();
    refused.subscribe(listener);
    refused.notify();
    expect(listener).toHaveBeenCalledTimes(1);

    class Closed {
      onmessage: unknown = null;
      postMessage() {
        throw new Error("InvalidStateError");
      }
      close() {}
    }
    const closed = createChangeHub("x", Closed as unknown as new (name: string) => BroadcastChannel);
    closed.subscribe(listener);
    expect(() => closed.notify()).not.toThrow();
    expect(listener).toHaveBeenCalledTimes(2);
    closed.close();
  });
});

describe("ReadyDatabase.subscribe : prévenu après chaque écriture validée", () => {
  it("une écriture, une opération groupée (une seule notification), un échec (aucune)", async () => {
    const app = await openReady(testEnv());
    const listener = vi.fn();
    const stop = app.subscribe(listener);

    await app.repositories.subjects.create(draftOf(make.subject()));
    expect(listener).toHaveBeenCalledTimes(1);

    await app.transaction(async () => {
      await app.repositories.subjects.create(draftOf(make.subject()));
      await app.repositories.subjects.create(draftOf(make.subject()));
      // Pas encore validé : personne n'est prévenu
      expect(listener).toHaveBeenCalledTimes(1);
    });
    expect(listener).toHaveBeenCalledTimes(2);

    await expect(app.repositories.subjects.create({ customName: "" } as never)).rejects.toThrow();
    expect(listener).toHaveBeenCalledTimes(2);

    stop();
    await app.repositories.subjects.create(draftOf(make.subject()));
    expect(listener).toHaveBeenCalledTimes(2);
    app.close();
  });
  it("un abonné en erreur ne fait pas passer l'écriture pour un échec", async () => {
    const app = await openReady(testEnv());
    app.ctx.onCommit = () => {
      throw new Error("panne");
    };
    const created = await app.repositories.subjects.create(draftOf(make.subject()));
    expect(await app.repositories.subjects.get(created.id)).toBeDefined();
    app.close();
  });
  it("import d'une sauvegarde : prévenu aussi", async () => {
    const app = await openReady(testEnv());
    const listener = vi.fn();
    app.subscribe(listener);
    const { backup } = await app.exportBackup();
    await app.importBackup(backup.content);
    expect(listener).toHaveBeenCalled();
    app.close();
  });
});
