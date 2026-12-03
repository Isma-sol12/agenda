/* =========================================================
   Aides e2e : premier lancement (étape 3.1)

   Depuis 3.1, une base vierge affiche d'abord le premier lancement.
   completeQuickSetup() le termine au plus court (autre canton, aucune
   matière suggérée), pour les tests qui portent sur un autre écran.
   ========================================================= */
import { expect, type Page } from "@playwright/test";

export const APP = "/agenda/app/";

export async function continueStep(page: Page, name: string | RegExp = "Continuer") {
  await page.getByRole("button", { name }).click();
}

/** Premier lancement minimal : prénom passé, autre canton, établissement saisi, une période, aucune matière. */
export async function completeQuickSetup(page: Page) {
  await page.goto(APP);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment t'appelles-tu ?");
  await continueStep(page, "Passer");
  await page.getByRole("combobox", { name: "Canton" }).selectOption("other");
  await continueStep(page);
  await page.getByRole("textbox", { name: "Nom de l'établissement" }).fill("Mon école");
  await page.getByRole("radio", { name: "1re" }).check();
  await continueStep(page);
  await page.getByLabel("Premier jour").fill("24.08.2026");
  await page.getByLabel("Dernier jour").fill("25.06.2027");
  await continueStep(page);
  await page.getByRole("radio", { name: "1", exact: true }).check();
  await continueStep(page);
  await continueStep(page, "Terminer · matières : 0");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matières");
}

/** Collège de Genève, André-Chavanne, 1re, deux périodes, matières suggérées. */
export async function completeCollegeSetup(page: Page) {
  await page.goto(APP);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment t'appelles-tu ?");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Prénom (facultatif)" }).fill("Léa");
  await continueStep(page);
  await page.getByRole("combobox", { name: "Canton" }).selectOption("geneve");
  await page.getByRole("radio", { name: "Collège de Genève" }).check();
  await continueStep(page);
  await page.getByRole("combobox", { name: "Établissement" }).selectOption("andre-chavanne");
  await page.getByRole("radio", { name: "1re" }).check();
  await expect(page.getByRole("region", { name: "Ce qu'Agendo sait de ton école" })).toContainText("Règles vérifiées : 10 · à confirmer : 5");
  await continueStep(page);
  await page.getByLabel("Premier jour").fill("24.08.2026");
  await page.getByLabel("Dernier jour").fill("25.06.2027");
  await continueStep(page);
  await page.getByRole("radio", { name: "2", exact: true }).check();
  await continueStep(page);
  await expect(page.getByRole("checkbox", { name: "Mathématiques" })).toBeChecked();
  await continueStep(page, "Terminer · matières : 12");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matières");
  await expect(page.getByText("12 matière(s)")).toBeVisible();
}

/**
 * Ajoute une note directement dans IndexedDB (aucun écran de notes avant 3.5),
 * dans la période donnée par son rang : sert à vérifier qu'aucune note n'est perdue.
 */
export async function insertGrade(page: Page, periodOrder: number): Promise<string> {
  return page.evaluate(async (order) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("agendo");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const all = <T,>(store: string) =>
      new Promise<T[]>((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result as T[]);
        request.onerror = () => reject(request.error);
      });
    const periods = await all<{ id: string; order: number; start: string; deletedAt?: string }>("periods");
    const subjects = await all<{ id: string; deletedAt?: string }>("subjects");
    const period = periods.find((p) => p.order === order && p.deletedAt === undefined);
    const subject = subjects.find((s) => s.deletedAt === undefined);
    if (period === undefined || subject === undefined) throw new Error("période ou matière absente");
    const now = new Date().toISOString();
    const grade = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, rev: 1, updatedBy: crypto.randomUUID(), subjectId: subject.id, periodId: period.id, value: 500, weight: 100, date: period.start };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("grades", "readwrite");
      tx.objectStore("grades").add(grade);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return grade.id;
  }, periodOrder);
}

/** Nombre d'enregistrements actifs d'une collection, lu dans IndexedDB. */
export async function countLive(page: Page, store: string): Promise<number> {
  return page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("agendo");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<Array<{ deletedAt?: string }>>((resolve, reject) => {
      const request = db.transaction(name).objectStore(name).getAll();
      request.onsuccess = () => resolve(request.result as Array<{ deletedAt?: string }>);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return rows.filter((r) => r.deletedAt === undefined).length;
  }, store);
}

/** Tous les enregistrements d'une collection (corbeille comprise), lus dans IndexedDB. */
export async function readStore<T = Record<string, unknown>>(page: Page, store: string): Promise<T[]> {
  return page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("agendo");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      const request = db.transaction(name).objectStore(name).getAll();
      request.onsuccess = () => resolve(request.result as unknown[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return rows;
  }, store) as Promise<T[]>;
}
