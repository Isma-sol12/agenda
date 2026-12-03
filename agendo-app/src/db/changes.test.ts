/* Tests de changesSince() : l'interface préparée pour la synchronisation future */
import { describe, expect, it } from "vitest";
import { draftOf, openReady, seed, testEnv } from "../../tests/fixtures/db";
import { make, sampleDataset } from "../../tests/fixtures/domain";
import type { Timestamp } from "../domain/schemas/common";

const DAY = 86_400_000;

describe("changesSince", () => {
  it("base vide : aucun changement, pas de curseur", async () => {
    const app = await openReady(testEnv());
    expect(await app.changesSince()).toEqual({ changes: [], purged: [], cursor: undefined });
    const since = "2026-01-01T00:00:00.000Z" as Timestamp;
    expect(await app.changesSince(since)).toEqual({ changes: [], purged: [], cursor: since });
  });
  it("sans date : tout, profil compris, réglages exclus, dans l'ordre des modifications", async () => {
    const app = await openReady(testEnv());
    const { data } = sampleDataset();
    await seed(app.ctx.db, data);
    const { changes, cursor } = await app.changesSince();
    const total = Object.values(data).filter(Array.isArray).flat().length + 1; // + profil
    expect(changes).toHaveLength(total);
    expect(changes.map((c) => c.collection)).toContain("profile");
    expect(changes.some((c) => (c.collection as string) === "settings")).toBe(false);
    expect(cursor).toBe(data.profile?.updatedAt);
  });
  it("le curseur ne fait ni manquer ni répéter un changement (même milliseconde, horloge qui recule)", async () => {
    const env = testEnv();
    const app = await openReady(env);
    const { years, teachers } = app.repositories;
    const y = await years.create(draftOf(make.year()));
    const first = await app.changesSince();
    expect(first.changes.map((c) => c.record.id)).toEqual([y.id]);

    // Même milliseconde, puis horloge de l'appareil qui recule d'une heure
    const t1 = await teachers.create(draftOf(make.teacher()));
    env.clock.advance(-3_600_000);
    const t2 = await teachers.create(draftOf(make.teacher({ displayName: "Mme Keller" })));
    expect(t1.updatedAt < t2.updatedAt).toBe(true);
    expect(y.updatedAt < t1.updatedAt).toBe(true);

    const second = await app.changesSince(first.cursor);
    expect(second.changes.map((c) => c.record.id)).toEqual([t1.id, t2.id]);
    const third = await app.changesSince(second.cursor);
    expect(third).toEqual({ changes: [], purged: [], cursor: second.cursor });
  });
  it("modification et suppression douce apparaissent ; l'effacement définitif est dans « purged »", async () => {
    const env = testEnv();
    const app = await openReady(env);
    const { years, goals } = app.repositories;
    const year = await years.create(draftOf(make.year()));
    const goal = await goals.create(draftOf(make.goal({ yearId: year.id })));
    const start = (await app.changesSince()).cursor;
    await years.update(year.id, { label: "2026-27" });
    await goals.remove(goal.id);
    const changes = await app.changesSince(start);
    expect(changes.changes.map((c) => [c.collection, c.record.rev, c.record.deletedAt !== undefined])).toEqual([
      ["years", 2, false],
      ["goals", 2, true],
    ]);
    env.clock.advance(31 * DAY);
    const afterDelete = changes.cursor;
    await app.purgeDeleted(new Date(env.clock.now().getTime() - 30 * DAY).toISOString() as Timestamp);
    const purged = await app.changesSince(afterDelete);
    expect(purged.changes).toEqual([]);
    expect(purged.purged).toEqual([{ collection: "goals", id: goal.id, at: purged.cursor }]);
    expect((await app.changesSince()).purged).toHaveLength(1);
  });
  it("un enregistrement illisible n'est jamais transmis", async () => {
    const app = await openReady(testEnv());
    await app.ctx.db.years.put({ ...make.year(), label: "" } as never);
    expect((await app.changesSince()).changes).toEqual([]);
  });
  it("ordre stable : par date, puis par collection, puis par identifiant", async () => {
    const app = await openReady(testEnv());
    const t = "2026-08-20T08:00:00.000Z";
    const a = make.teacher({ updatedAt: t });
    const b = make.teacher({ updatedAt: t });
    const y = make.year({ updatedAt: t });
    await app.ctx.db.teachers.bulkPut([b, a] as never[]);
    await app.ctx.db.years.put(y as never);
    expect((await app.changesSince()).changes.map((c) => c.record.id)).toEqual([y.id, ...[a.id, b.id].sort()]);
  });
  it("plusieurs effacements définitifs : triés par date puis par identifiant", async () => {
    const app = await openReady(testEnv());
    const e = (recordId: string, at: string) => ({ id: recordId, batchId: "b", kind: "purge" as const, collection: "teachers" as const, recordId, rootId: recordId, at });
    await app.ctx.db.deletionLog.bulkAdd([e("c", "2026-01-02T00:00:00.000Z"), e("b", "2026-01-01T00:00:00.000Z"), e("a", "2026-01-01T00:00:00.000Z")]);
    expect((await app.changesSince()).purged.map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
});
