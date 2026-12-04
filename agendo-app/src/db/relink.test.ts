/* =========================================================
   « Annuler » la suppression d'un cours : rétablissement PRUDENT des liens
   de ses devoirs (étape 3.4.4, décision D14), sur une vraie base
   (fake-indexeddb).

   - Un devoir resté exactement tel que la suppression l'a laissé
     retrouve son lien ; tout autre devoir est laissé tel quel, jamais
     écrasé (modifié, fait, supprimé, matière archivée…), y compris quand
     la modification vient d'un autre onglet.
   - Tout ou rien : un échec d'écriture n'enregistre aucune modification
     partielle (ni cours, ni exception, ni lien, ni journal).
   - Sans trace au journal, rien n'est relié (prudence). Le journal
     voyage avec les sauvegardes : aller-retour vérifié dans backup.test.ts.
   ========================================================= */
import { afterEach, describe, expect, it, vi } from "vitest";
import { openReady, seed, testEnv } from "../../tests/fixtures/db";
import { sampleBackup } from "../../tests/fixtures/backup";
import { make, sampleDataset } from "../../tests/fixtures/domain";
import { newId } from "../domain/ids";
import type { Homework } from "../domain/schemas/homework";
import { RepositoryError } from "./errors";
import type { ReadyDatabase } from "./open";

afterEach(() => {
  vi.restoreAllMocks();
});

/** Un cours avec son exception et DEUX devoirs liés ; un troisième devoir de la matière, sans lien. */
async function setup() {
  const env = testEnv();
  const app = await openReady(env);
  const s = sampleDataset();
  const second = make.homework({ subjectId: s.maths.id, courseId: s.course.id, text: "Deuxième devoir lié" }) as Homework;
  const free = make.homework({ subjectId: s.maths.id, text: "Sans lien" }) as Homework;
  await seed(app.ctx.db, { ...s.data, homework: [s.homework, second, free] });
  return { env, app, repos: app.repositories, s, second, free };
}

const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof RepositoryError ? e.code : String(e)),
  );

/** Tout l'état qui compte, pour vérifier qu'un échec ne laisse RIEN de partiel. */
async function snapshot(app: ReadyDatabase) {
  const db = app.ctx.db;
  return { courses: await db.courses.toArray(), exceptions: await db.courseExceptions.toArray(), homework: await db.homework.toArray(), log: await db.deletionLog.toArray() };
}

describe("rétablissement des liens", () => {
  it("devoirs restés intacts : liens rétablis, dans la même opération que le cours ; journalisé", async () => {
    const { app, repos, s, second, free } = await setup();
    await repos.courses.remove(s.course.id);
    const restored = await repos.courses.restore(s.course.id);
    expect(restored.map((r) => r.id).slice(0, 2)).toEqual([s.course.id, s.exception.id]);
    expect(restored.map((r) => r.id).slice(2).sort()).toEqual([s.homework.id, second.id].sort());
    for (const id of [s.homework.id, second.id]) expect((await repos.homework.get(id))?.courseId).toBe(s.course.id);
    // Le devoir qui n'était pas lié ne le devient pas
    expect(await repos.homework.get(free.id)).toEqual(free);
    const restores = (await app.ctx.db.deletionLog.toArray()).filter((e) => e.kind === "restore");
    expect(new Set(restores.map((e) => e.batchId)).size).toBe(1);
    expect(restores.filter((e) => e.field === "courseId").map((e) => e.recordId).sort()).toEqual([s.homework.id, second.id].sort());
    expect(app.integrityIssues).toEqual([]);
  });

  it("devoir modifié entre-temps (texte) : jamais écrasé ni relié ; l'autre devoir est relié", async () => {
    const { repos, s, second } = await setup();
    await repos.courses.remove(s.course.id);
    const detached = await repos.homework.get(s.homework.id);
    const edited = await repos.homework.update(s.homework.id, { text: "Modifié après la suppression" }, { expectedRev: detached?.rev as number });
    await repos.courses.restore(s.course.id);
    expect(await repos.homework.get(s.homework.id)).toEqual(edited);
    expect((await repos.homework.get(second.id))?.courseId).toBe(s.course.id);
  });

  it("devoir marqué « fait », supprimé, ou supprimé puis restauré entre-temps : pas de lien", async () => {
    const { repos, s, second, app } = await setup();
    await repos.courses.remove(s.course.id);
    const one = await repos.homework.get(s.homework.id);
    const done = await repos.homework.update(s.homework.id, { doneAt: "2026-09-02T10:00:00.000Z" as never }, { expectedRev: one?.rev as number });
    await repos.homework.remove(second.id);
    await repos.courses.restore(s.course.id);
    expect(await repos.homework.get(s.homework.id)).toEqual(done);
    expect(await repos.homework.get(second.id)).toBeUndefined();
    expect((await repos.homework.getIncludingDeleted(second.id))?.courseId).toBeUndefined();

    // Supprimé puis restauré : il a changé depuis la suppression du cours
    await repos.courses.remove(s.course.id);
    await repos.homework.restore(second.id);
    const back = await repos.homework.get(second.id);
    await repos.courses.restore(s.course.id);
    expect(await repos.homework.get(second.id)).toEqual(back);
    expect(app.integrityIssues).toEqual([]);
  });

  it("matière archivée entre-temps : aucun lien rétabli (le cours revient quand même)", async () => {
    const { repos, s, second } = await setup();
    await repos.courses.remove(s.course.id);
    await repos.subjects.archive(s.maths.id);
    await repos.courses.restore(s.course.id);
    expect(await repos.courses.get(s.course.id)).toBeDefined();
    for (const id of [s.homework.id, second.id]) expect((await repos.homework.get(id))?.courseId).toBeUndefined();
  });

  it("modification venue d'un AUTRE onglet entre la suppression et « Annuler » : rien n'est écrasé", async () => {
    const { env, repos, s, second } = await setup();
    const other = await openReady(env);
    await repos.courses.remove(s.course.id);
    const seen = await other.repositories.homework.get(second.id);
    const edited = await other.repositories.homework.update(second.id, { priority: 3 }, { expectedRev: seen?.rev as number });
    await repos.courses.restore(s.course.id);
    expect(await repos.homework.get(second.id)).toEqual(edited);
    expect((await repos.homework.get(s.homework.id))?.courseId).toBe(s.course.id);
    other.close();
  });

  it("« Annuler » touché dans deux onglets en même temps : une seule restauration, chaque lien rétabli une fois", async () => {
    const { env, repos, s } = await setup();
    const other = await openReady(env);
    await repos.courses.remove(s.course.id);
    const detachedRev = (await repos.homework.get(s.homework.id))?.rev as number;
    const results = await Promise.all([codeOf(repos.courses.restore(s.course.id)), codeOf(other.repositories.courses.restore(s.course.id))]);
    expect(results.sort()).toEqual(["notDeleted", "ok"]);
    expect(await repos.homework.get(s.homework.id)).toMatchObject({ courseId: s.course.id, rev: detachedRev + 1 });
    other.close();
  });

  it("échec d'écriture pendant la restauration (stockage plein) : AUCUNE modification partielle", async () => {
    const { app, repos, s } = await setup();
    await repos.courses.remove(s.course.id);
    const before = await snapshot(app);
    // Le cours et l'exception sont écrits avant les devoirs : l'échec arrive au milieu
    const coursePut = vi.spyOn(app.ctx.db.table("courses"), "put");
    const homeworkPut = vi.spyOn(app.ctx.db.table("homework"), "put").mockRejectedValueOnce(new DOMException("plein", "QuotaExceededError"));
    expect(await codeOf(repos.courses.restore(s.course.id))).toBe("storageFull");
    // Le cours avait bien été écrit dans la transaction avant l'échec : il a été annulé avec elle
    expect(coursePut).toHaveBeenCalledTimes(1);
    expect(homeworkPut).toHaveBeenCalledTimes(1);
    expect(await snapshot(app)).toEqual(before);
    // Après l'échec, « Annuler » fonctionne normalement
    vi.restoreAllMocks();
    await repos.courses.restore(s.course.id);
    expect((await repos.homework.get(s.homework.id))?.courseId).toBe(s.course.id);
  });

  it("échec en écrivant le journal : rien n'est enregistré non plus", async () => {
    const { app, repos, s } = await setup();
    await repos.courses.remove(s.course.id);
    const before = await snapshot(app);
    const add = app.ctx.db.deletionLog.add.bind(app.ctx.db.deletionLog);
    let calls = 0;
    vi.spyOn(app.ctx.db.deletionLog, "add").mockImplementation(((entry: Parameters<typeof add>[0]) => {
      calls += 1;
      // Les entrées du cours et de l'exception passent, celle d'un lien échoue
      if (calls === 3) return Promise.reject(new Error("panne"));
      return add(entry);
    }) as typeof add);
    expect(await codeOf(repos.courses.restore(s.course.id))).not.toBe("ok");
    expect(calls).toBe(3);
    expect(await snapshot(app)).toEqual(before);
  });

  it("sans trace au journal (par exemple données importées sans journal) : le cours revient, aucun lien inventé", async () => {
    const { app, repos, s } = await setup();
    await repos.courses.remove(s.course.id);
    await app.ctx.db.deletionLog.filter((e) => e.kind === "detach").delete();
    await repos.courses.restore(s.course.id);
    expect(await repos.courses.get(s.course.id)).toBeDefined();
    expect((await repos.homework.get(s.homework.id))?.courseId).toBeUndefined();
  });

  it("deux suppressions successives : seule la dernière compte", async () => {
    const { repos, s, second } = await setup();
    await repos.courses.remove(s.course.id);
    await repos.courses.restore(s.course.id);
    // Le deuxième devoir quitte le cours, puis le cours est de nouveau supprimé et rétabli
    const linked = await repos.homework.get(second.id);
    const unlinked = await repos.homework.update(second.id, { courseId: undefined }, { expectedRev: linked?.rev as number });
    await repos.courses.remove(s.course.id);
    await repos.courses.restore(s.course.id);
    expect((await repos.homework.get(s.homework.id))?.courseId).toBe(s.course.id);
    expect(await repos.homework.get(second.id)).toEqual(unlinked);
  });
});

/* ---------- Détection des modifications : horloge, onglets, sauvegardes, appareils ---------- */

/** Date inscrite au journal pour le devoir détaché (date de la suppression). */
async function traceOf(app: ReadyDatabase, homeworkId: string): Promise<string> {
  const trace = (await app.ctx.db.deletionLog.toArray()).find((e) => e.kind === "detach" && e.recordId === homeworkId);
  if (trace === undefined) throw new Error("trace absente");
  return trace.at;
}
/** Identifiant d'un autre appareil (UUID v4 valide, différent de celui de cette base). */
const OTHER_DEVICE = newId();
const plusMs = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();

describe("détection d'une modification faite entre la suppression et « Annuler »", () => {
  it("MÊME MILLISECONDE (horloge de l'appareil figée) : la modification prend la milliseconde suivante, jamais écrasée", async () => {
    const { env, app, repos, s } = await setup();
    const frozen = env.clock.now().toISOString();
    await repos.courses.remove(s.course.id);
    const at = await traceOf(app, s.homework.id);
    const detached = await repos.homework.get(s.homework.id);
    const edited = await repos.homework.update(s.homework.id, { text: "Modifié dans la même milliseconde" }, { expectedRev: detached?.rev as number });
    // L'horloge n'a pas bougé : suppression et modification ont eu lieu à la même heure de l'appareil
    expect(env.clock.now().toISOString()).toBe(frozen);
    expect(edited.updatedAt).toBe(plusMs(at, 1));
    await repos.courses.restore(s.course.id);
    expect(await repos.homework.get(s.homework.id)).toEqual(edited);
  });

  it("AUTRE ONGLET, même milliseconde : dates distinctes (une transaction à la fois sur la base), jamais écrasée", async () => {
    const { env, app, repos, s, second } = await setup();
    const other = await openReady(env);
    const frozen = env.clock.now().toISOString();
    await repos.courses.remove(s.course.id);
    const at = await traceOf(app, second.id);
    const seen = await other.repositories.homework.get(second.id);
    const edited = await other.repositories.homework.update(second.id, { text: "Changé dans l'autre onglet" }, { expectedRev: seen?.rev as number });
    expect(env.clock.now().toISOString()).toBe(frozen);
    expect(edited.updatedAt > at).toBe(true);
    await repos.courses.restore(s.course.id);
    expect(await repos.homework.get(second.id)).toEqual(edited);
    expect((await repos.homework.get(s.homework.id))?.courseId).toBe(s.course.id);
    other.close();
  });

  it("HORLOGE QUI RECULE d'une heure après la suppression : la modification reste datée après, jamais écrasée", async () => {
    const { env, app, repos, s, second } = await setup();
    await repos.courses.remove(s.course.id);
    const at = await traceOf(app, s.homework.id);
    env.clock.advance(-3_600_000);
    const detached = await repos.homework.get(s.homework.id);
    const edited = await repos.homework.update(s.homework.id, { priority: 3 }, { expectedRev: detached?.rev as number });
    expect(edited.updatedAt > at).toBe(true);
    expect(edited.updatedAt > env.clock.now().toISOString()).toBe(true);
    await repos.courses.restore(s.course.id);
    expect(await repos.homework.get(s.homework.id)).toEqual(edited);
    // Le devoir resté intact est relié malgré l'horloge qui recule
    expect((await repos.homework.get(second.id))?.courseId).toBe(s.course.id);
  });

  it("IMPORT D'UNE SAUVEGARDE prise juste après la suppression : état cohérent, lien rétabli ; modifié après l'import : jamais écrasé", async () => {
    const source = await openReady(testEnv());
    const sample = sampleBackup();
    await seed(source.ctx.db, sample.data);
    await source.repositories.courses.remove(sample.course.id);
    const { backup } = await source.exportBackup();

    // a) Import puis « Annuler » : devoir et journal reviennent ensemble à l'état d'après la suppression
    const env = testEnv();
    const target = await openReady(env);
    await target.importBackup(backup.content);
    await target.repositories.courses.restore(sample.course.id);
    expect((await target.repositories.homework.get(sample.homework.id))?.courseId).toBe(sample.course.id);

    // b) Import, horloge de l'appareil EN RETARD sur les données importées, modification, puis « Annuler »
    const late = testEnv();
    late.clock.set("2020-01-01T00:00:00.000Z");
    const other = await openReady(late);
    await other.importBackup(backup.content);
    const at = await traceOf(other, sample.homework.id);
    const current = await other.repositories.homework.get(sample.homework.id);
    const edited = await other.repositories.homework.update(sample.homework.id, { text: "Modifié après l'import" }, { expectedRev: current?.rev as number });
    // L'import a avancé l'horloge de la base : la modification est datée après la suppression importée
    expect(edited.updatedAt > at).toBe(true);
    await other.repositories.courses.restore(sample.course.id);
    expect(await other.repositories.homework.get(sample.homework.id)).toEqual(edited);
    for (const app of [source, target, other]) app.close();
  });

  it("AUTRE APPAREIL : cours modifié AVANT par un autre appareil puis supprimé ici : relié (c'est l'appareil de la SUPPRESSION qui compte)", async () => {
    const { app, repos, s } = await setup();
    // Dernière modification du cours avant la suppression : un autre appareil
    const course = await app.ctx.db.courses.get(s.course.id);
    await app.ctx.db.courses.put({ ...course, updatedBy: OTHER_DEVICE } as never);
    await repos.courses.remove(s.course.id);
    const deleted = await repos.courses.getIncludingDeleted(s.course.id);
    expect(deleted?.updatedBy).toBe(app.ctx.deviceId);
    await repos.courses.restore(s.course.id);
    expect((await repos.homework.get(s.homework.id))?.courseId).toBe(s.course.id);
  });

  it("AUTRE APPAREIL : devoir réécrit ailleurs avec EXACTEMENT la même date (future synchronisation) : jamais écrasé", async () => {
    const { app, repos, s, second } = await setup();
    await repos.courses.remove(s.course.id);
    const at = await traceOf(app, s.homework.id);
    // Simule une écriture arrivée d'un autre appareil : même date que la suppression, autre appareil
    const detached = await app.ctx.db.homework.get(s.homework.id);
    const synced = { ...detached, rev: (detached?.rev as number) + 1, text: "Écrit sur un autre appareil", updatedAt: at, updatedBy: OTHER_DEVICE };
    await app.ctx.db.homework.put(synced as never);
    await repos.courses.restore(s.course.id);
    expect(await app.ctx.db.homework.get(s.homework.id)).toEqual(synced);
    expect((await repos.homework.get(second.id))?.courseId).toBe(s.course.id);
  });

  it("cours révisé APRÈS sa suppression (son appareil n'est plus celui de la suppression) : suppression non attestée, aucun lien", async () => {
    const { app, repos, s } = await setup();
    await repos.courses.remove(s.course.id);
    const deleted = await app.ctx.db.courses.get(s.course.id);
    await app.ctx.db.courses.put({ ...deleted, rev: (deleted?.rev as number) + 1, updatedAt: plusMs(deleted?.updatedAt as string, 5), updatedBy: OTHER_DEVICE } as never);
    await repos.courses.restore(s.course.id);
    expect(await repos.courses.get(s.course.id)).toBeDefined();
    expect((await repos.homework.get(s.homework.id))?.courseId).toBeUndefined();
  });
});
