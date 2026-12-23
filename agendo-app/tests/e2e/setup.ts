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

/** Premier lancement minimal : prénom passé, autre canton, établissement saisi (fictif par défaut), une période, aucune matière. */
export async function completeQuickSetup(page: Page, school = "Mon école") {
  await page.goto(APP);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment t'appelles-tu ?");
  await continueStep(page, "Passer");
  await page.getByRole("combobox", { name: "Canton" }).selectOption("other");
  await continueStep(page);
  await page.getByRole("textbox", { name: "Nom de l'établissement" }).fill(school);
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

/** Horaire : passer à la vue semaine (l'onglet s'ouvre sur le jour). */
export async function showWeek(page: Page) {
  await page.getByRole("button", { name: "Semaine", exact: true }).click();
}

/** Bouton à maintenir (0,9 s) : maintien complet. */
export const HOLD = { delay: 1100 };

export interface CourseEntry {
  subject: string;
  day: string;
  /** Plages « H3 » à « H4 », ou heures libres « 8h15 » à « 9h00 ». */
  from: string;
  to: string;
  week?: "Toutes les semaines" | "Semaine A" | "Semaine B";
  room?: string;
  teacher?: string;
}

/** Ajoute un cours par l'interface de l'onglet Horaire (étape 3.3). */
export async function addCourse(page: Page, entry: CourseEntry) {
  await page.getByRole("button", { name: "Ajouter un cours" }).first().click();
  const form = page.getByRole("form", { name: "Nouveau cours" });
  await form.getByRole("combobox", { name: "Matière" }).selectOption({ label: entry.subject });
  await form.getByRole("radio", { name: entry.day, exact: true }).check();
  if (/^H\d+$/.test(entry.from)) {
    await form.getByRole("radio", { name: "Plages H1, H2…" }).check();
    await form.getByRole("combobox", { name: "De la plage" }).selectOption(entry.from);
    await form.getByRole("combobox", { name: "À la plage" }).selectOption(entry.to);
  } else {
    if ((await form.getByRole("radio", { name: "Heures libres" }).count()) > 0) await form.getByRole("radio", { name: "Heures libres" }).check();
    await form.getByRole("textbox", { name: "Début" }).fill(entry.from);
    await form.getByRole("textbox", { name: "Fin" }).fill(entry.to);
  }
  if (entry.week !== undefined) await form.getByRole("radio", { name: entry.week }).check();
  if (entry.room !== undefined) await form.getByRole("textbox", { name: "Salle" }).fill(entry.room);
  if (entry.teacher !== undefined) await form.getByLabel("Enseignant·e").fill(entry.teacher);
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(form).toHaveCount(0);
}

export interface HomeworkSeed {
  /** Clé du catalogue de la matière (ex. « maths »). */
  subject: string;
  text: string;
  dueDate: string;
  priority?: 1 | 2 | 3;
  doneAt?: string;
}

/**
 * Ajoute des devoirs directement dans IndexedDB (le formulaire arrive à
 * l'étape 3.4.3). Enregistrements complets et valides, comme ceux de
 * l'app ; recharger la page ensuite pour les voir.
 */
export async function insertHomework(page: Page, seeds: HomeworkSeed[]): Promise<void> {
  await page.evaluate(async (list) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("agendo");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const subjects = await new Promise<Array<{ id: string; catalogKey?: string; deletedAt?: string }>>((resolve, reject) => {
      const request = db.transaction("subjects").objectStore("subjects").getAll();
      request.onsuccess = () => resolve(request.result as Array<{ id: string; catalogKey?: string; deletedAt?: string }>);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    const records = list.map((seed) => {
      const subject = subjects.find((s) => s.catalogKey === seed.subject && s.deletedAt === undefined);
      if (subject === undefined) throw new Error(`matière ${seed.subject} absente`);
      return {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        rev: 1,
        updatedBy: crypto.randomUUID(),
        subjectId: subject.id,
        text: seed.text,
        dueDate: seed.dueDate,
        priority: seed.priority ?? 2,
        ...(seed.doneAt === undefined ? {} : { doneAt: seed.doneAt }),
      };
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("homework", "readwrite");
      for (const r of records) tx.objectStore("homework").add(r);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, seeds);
}
