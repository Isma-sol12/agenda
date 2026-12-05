/* =========================================================
   Devoirs et horaire dans l'interface (étape 3.4.4b), avec la vraie base
   (fake-indexeddb) et une année réaliste : « Devoirs pour ce cours » dans
   la fiche (D9, sans doublon), lignes de l'onglet Devoirs (D10), ajout
   lié au cours (D11), feuille d'un devoir lié (D12), changement de
   matière d'un cours (D13) puis « Annuler » (liens rétablis, complet ou
   partiel), suppression du cours puis « Annuler » (D14).
   ========================================================= */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { must } from "../../../tests/fixtures/domain";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import { checkIntegrity } from "../../domain/relations";
import type { ReadyDatabase } from "../../db/open";
import type { LocalDate } from "../../domain/schemas/common";
import { ToastProvider } from "../../ui/components/Toast";
import { SchedulePage } from "../schedule/SchedulePage";
import { addHomework } from "./actions";
import { HomeworkPage } from "./HomeworkPage";
import { courseLabel } from "./HomeworkForm";

/** Lundi 30 novembre 2026, 8h20 (heure de l'appareil). */
const MONDAY = new Date(2026, 10, 30, 8, 20);
const d = (s: string) => s as LocalDate;
const MATHS_MONDAY = /^Mathématiques\b.*, lundi 30 nov\.$/;
const FRENCH_TUESDAY = /^Français\b.*, mardi 1 déc\.$/;
const LINKED = "Lié au cours du lundi 8h00.";
const quota = () => new DOMException("plein", "QuotaExceededError");

afterEach(() => {
  vi.restoreAllMocks();
});

function renderPage(db: ReadyDatabase, page: "schedule" | "homework" = "schedule") {
  return render(
    <MemoryRouter initialEntries={[page === "schedule" ? "/schedule" : "/homework"]}>
      <DatabaseProvider opening={Promise.resolve(db)}>
        <ClockProvider now={() => MONDAY}>
          <ToastProvider>{page === "schedule" ? <SchedulePage /> : <HomeworkPage />}</ToastProvider>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

async function device() {
  const db = await openReady(testEnv());
  const ids = await fillSchoolYear(db);
  return { db, ids };
}

/** Ouvre la fiche d'un cours ; renvoie la feuille et sa section « Devoirs pour ce cours ». */
async function openDetail(name: RegExp, title = "Mathématiques") {
  await userEvent.click(await screen.findByRole("button", { name }));
  const sheet = await screen.findByRole("dialog", { name: title });
  return { sheet, section: within(sheet).getByRole("region", { name: "Devoirs pour ce cours" }) };
}

const texts = (section: HTMLElement) => within(section).queryAllByRole("listitem").map((li) => within(li).getByRole("button").querySelector("b")?.textContent);

describe("courseLabel", () => {
  it("jour et heure du cours", () => {
    expect(courseLabel({ weekday: 2, start: "10:15" as never })).toBe("mardi 10h15");
  });
});

describe("« Devoirs pour ce cours » (D9, D10)", () => {
  it("devoirs à faire liés au cours ET ceux de la matière à rendre ce jour-là, chacun UNE fois ; ni faits, ni autre matière, ni liés à un autre cours", async () => {
    const { db, ids } = await device();
    const r = db.repositories;
    // Deuxième cours de maths (jeudi) : un devoir lié à lui, à rendre lundi, n'est pas pour le cours du lundi
    const thursday = await r.courses.create({ yearId: ids.year.id, subjectId: ids.maths.id, weekday: 4, start: "13:30" as never, end: "14:15" as never, week: "AB", source: "manual" });
    const both = await addHomework(db, { subjectId: ids.maths.id, text: "Lié ET pour ce jour", dueDate: d("2026-11-30"), priority: 3 }, ids.mathsCourse.id);
    await addHomework(db, { subjectId: ids.maths.id, text: "Pour ce jour, sans lien", dueDate: d("2026-11-30"), priority: 2 });
    await addHomework(db, { subjectId: ids.maths.id, text: "Lié au cours du jeudi", dueDate: d("2026-11-30"), priority: 2 }, thursday.id);
    await addHomework(db, { subjectId: ids.maths.id, text: "Autre jour, sans lien", dueDate: d("2026-12-01"), priority: 2 });
    await addHomework(db, { subjectId: ids.french.id, text: "Français ce jour-là", dueDate: d("2026-11-30"), priority: 2 });
    const done = await addHomework(db, { subjectId: ids.maths.id, text: "Déjà fait", dueDate: d("2026-11-30"), priority: 2 }, ids.mathsCourse.id);
    await r.homework.update(done.id, { doneAt: "2026-11-29T18:00:00.000Z" as never }, { expectedRev: done.rev });
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    expect(texts(section)).toEqual(["Lié ET pour ce jour", "Pour ce jour, sans lien", "Exercices 4 à 7 p. 52"]);
    expect(within(section).getAllByText("Lié ET pour ce jour")).toHaveLength(1);
    expect(both.courseId).toBe(ids.mathsCourse.id);
    // Lignes de l'onglet Devoirs : case « Fait », priorité écrite, date limite
    expect(within(section).getByRole("checkbox", { name: "Fait : Lié ET pour ce jour" })).not.toBeChecked();
    expect(within(section).getByRole("link", { name: "Tous les devoirs de Mathématiques" })).toHaveAttribute("href", `/homework?subject=${ids.maths.id}`);
  });

  it("aucun devoir : message ; « ＋ » présent", async () => {
    const { db } = await device();
    renderPage(db);
    const { section } = await openDetail(FRENCH_TUESDAY, "Français");
    expect(within(section).getByText("Aucun devoir à faire pour ce cours.")).toBeInTheDocument();
    expect(within(section).getByRole("button", { name: "Ajouter un devoir pour ce cours" })).toBeInTheDocument();
  });

  it("matière archivée : devoirs affichés, pas de bouton d'ajout (D11)", async () => {
    const { db, ids } = await device();
    await db.repositories.subjects.archive(ids.maths.id);
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    expect(texts(section)).toEqual(["Exercices 4 à 7 p. 52"]);
    expect(within(section).queryByRole("button", { name: "Ajouter un devoir pour ce cours" })).toBeNull();
  });

  it("« Fait » d'un toucher : la ligne quitte la fiche ; « Annuler » la ramène ; refus : message", async () => {
    const { db, ids } = await device();
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    await userEvent.click(within(section).getByRole("checkbox", { name: "Fait : Exercices 4 à 7 p. 52" }));
    // Message DANS la fiche (le message temporaire de l'app serait caché derrière elle)
    expect(await within(section).findByText("« Exercices 4 à 7 p. 52 » : fait.")).toBeInTheDocument();
    expect(within(section).getByText("« Exercices 4 à 7 p. 52 » : fait.").closest("[aria-live]")).toHaveTextContent("« Exercices 4 à 7 p. 52 » : fait.Annuler");
    await waitFor(() => expect(texts(section)).toEqual([]));
    await userEvent.click(within(section).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(texts(section)).toEqual(["Exercices 4 à 7 p. 52"]));
    expect(within(section).queryByText(/ : fait\./)).toBeNull();
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).doneAt).toBeUndefined();
    // Écriture refusée : message, rien n'a changé
    vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(within(section).getByRole("checkbox", { name: "Fait : Exercices 4 à 7 p. 52" }));
    expect(await within(section).findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect(within(section).queryByRole("button", { name: "Annuler" })).toBeNull();
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).doneAt).toBeUndefined();
  });

  it("« Fait » puis « Annuler » refusé : message", async () => {
    const { db } = await device();
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    await userEvent.click(within(section).getByRole("checkbox", { name: "Fait : Exercices 4 à 7 p. 52" }));
    await within(section).findByText("« Exercices 4 à 7 p. 52 » : fait.");
    vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(within(section).getByRole("button", { name: "Annuler" }));
    expect(await within(section).findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
  });
});

describe("ajouter un devoir depuis la fiche (D11)", () => {
  it("matière déjà choisie, devoir lié au cours ; retour à la fiche, qui le montre", async () => {
    const { db, ids } = await device();
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    await userEvent.click(within(section).getByRole("button", { name: "Ajouter un devoir pour ce cours" }));
    const sheet = await screen.findByRole("dialog", { name: "Nouveau devoir" });
    expect(within(sheet).getByRole("radio", { name: /Mathématiques/ })).toBeChecked();
    expect(within(sheet).getByText(LINKED)).toBeInTheDocument();
    // La date reste à choisir (D11)
    expect(within(sheet).getByRole("radio", { name: /Demain/ })).not.toBeChecked();
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Fiche 12");
    await userEvent.click(within(sheet).getByRole("radio", { name: /Demain/ }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    expect(await within(await openedDetail()).findByText("« Fiche 12 » ajouté.")).toBeInTheDocument();
    expect(within(await openedDetail()).queryByRole("button", { name: "Annuler" })).toBeNull();
    await waitFor(async () => expect(texts(await openedDetail())).toEqual(["Fiche 12", "Exercices 4 à 7 p. 52"]));
    const saved = must((await db.repositories.homework.list()).find((h) => h.text === "Fiche 12"));
    expect(saved).toMatchObject({ subjectId: ids.maths.id, courseId: ids.mathsCourse.id, dueDate: "2026-12-01" });
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
  });

  it("autre matière choisie : prévenu, devoir enregistré SANS lien (jamais de lien vers un cours d'une autre matière)", async () => {
    const { db, ids } = await device();
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    await userEvent.click(within(section).getByRole("button", { name: "Ajouter un devoir pour ce cours" }));
    const sheet = await screen.findByRole("dialog", { name: "Nouveau devoir" });
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    expect(within(sheet).getByText("Autre matière que le cours du lundi 8h00 : le devoir ne sera plus lié à ce cours.")).toBeInTheDocument();
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Rédaction");
    await userEvent.click(within(sheet).getByRole("radio", { name: /Demain/ }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    expect(await within(await openedDetail()).findByText("« Rédaction » ajouté.")).toBeInTheDocument();
    const saved = must((await db.repositories.homework.list()).find((h) => h.text === "Rédaction"));
    expect(saved.subjectId).toBe(ids.french.id);
    expect(saved).not.toHaveProperty("courseId");
    expect(texts(await openedDetail())).not.toContain("Rédaction");
  });

  it("« Annuler » dans la feuille : retour à la fiche, rien d'écrit", async () => {
    const { db } = await device();
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    const before = (await db.repositories.homework.list()).length;
    await userEvent.click(within(section).getByRole("button", { name: "Ajouter un devoir pour ce cours" }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Nouveau devoir" })).getByRole("button", { name: "Annuler" }));
    await openedDetail();
    expect(await db.repositories.homework.list()).toHaveLength(before);
  });
});

/** La fiche du cours de maths, rouverte après la feuille d'un devoir. */
async function openedDetail() {
  const sheet = await screen.findByRole("dialog", { name: "Mathématiques" });
  return within(sheet).getByRole("region", { name: "Devoirs pour ce cours" });
}

describe("modifier ou supprimer un devoir depuis la fiche (D10, D12)", () => {
  it("toucher un devoir ouvre sa modification, qui indique son cours ; enregistré, retour à la fiche", async () => {
    const { db, ids } = await device();
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    await userEvent.click(within(section).getByRole("button", { name: /Exercices 4 à 7 p. 52/ }));
    const sheet = await screen.findByRole("dialog", { name: "Modifier le devoir" });
    expect(within(sheet).getByText(LINKED)).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("radio", { name: "Haute" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    expect(await within(await openedDetail()).findByText("« Exercices 4 à 7 p. 52 » modifié.")).toBeInTheDocument();
    expect(texts(await openedDetail())).toEqual(["Exercices 4 à 7 p. 52"]);
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id))).toMatchObject({ priority: 3, courseId: ids.mathsCourse.id });
  });

  it("changer la matière d'un devoir lié : prévenu, lien retiré (intégrité gardée), le devoir quitte la fiche", async () => {
    const { db, ids } = await device();
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    await userEvent.click(within(section).getByRole("button", { name: /Exercices 4 à 7 p. 52/ }));
    const sheet = await screen.findByRole("dialog", { name: "Modifier le devoir" });
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    expect(within(sheet).getByText("Autre matière que le cours du lundi 8h00 : le devoir ne sera plus lié à ce cours.")).toBeInTheDocument();
    // Retour à la matière du cours : le lien est de nouveau gardé
    await userEvent.click(within(sheet).getByRole("radio", { name: /Mathématiques/ }));
    expect(within(sheet).getByText(LINKED)).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    await within(await openedDetail()).findByText("« Exercices 4 à 7 p. 52 » modifié.");
    await waitFor(async () => expect(texts(await openedDetail())).toEqual([]));
    const saved = must(await db.repositories.homework.get(ids.linkedHomework.id));
    expect(saved.subjectId).toBe(ids.french.id);
    expect(saved).not.toHaveProperty("courseId");
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
  });

  it("supprimer depuis la fiche : confirmation, retour à la fiche ; « Annuler » le ramène, lien compris ; refus : message", async () => {
    const { db, ids } = await device();
    renderPage(db);
    const { section } = await openDetail(MATHS_MONDAY);
    await userEvent.click(within(section).getByRole("button", { name: /Exercices 4 à 7 p. 52/ }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Modifier le devoir" })).getByRole("button", { name: "Supprimer le devoir" }));
    await userEvent.click(within(await screen.findByRole("alertdialog", { name: "Supprimer ce devoir ?" })).getByRole("button", { name: "Supprimer" }));
    expect(await within(await openedDetail()).findByText("« Exercices 4 à 7 p. 52 » supprimé.")).toBeInTheDocument();
    await waitFor(async () => expect(texts(await openedDetail())).toEqual([]));
    await userEvent.click(within(await openedDetail()).getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect(texts(await openedDetail())).toEqual(["Exercices 4 à 7 p. 52"]));
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).courseId).toBe(ids.mathsCourse.id);
    // Supprimé de nouveau, puis « Annuler » refusé : message
    await userEvent.click(within(await openedDetail()).getByRole("button", { name: /Exercices 4 à 7 p. 52/ }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Modifier le devoir" })).getByRole("button", { name: "Supprimer le devoir" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Supprimer" }));
    await within(await openedDetail()).findByText("« Exercices 4 à 7 p. 52 » supprimé.");
    vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(within(await openedDetail()).getByRole("button", { name: "Annuler" }));
    expect(await within(await openedDetail()).findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
  });

  it("onglet Devoirs : la feuille d'un devoir lié indique aussi son cours ; un devoir sans lien, non", async () => {
    const { db } = await device();
    renderPage(db, "homework");
    await userEvent.click(await screen.findByRole("button", { name: /Exercices 4 à 7 p. 52/ }));
    let sheet = await screen.findByRole("dialog", { name: "Modifier le devoir" });
    expect(within(sheet).getByText(LINKED)).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(await screen.findByRole("button", { name: /Lire le chapitre 3/ }));
    sheet = await screen.findByRole("dialog", { name: "Modifier le devoir" });
    expect(within(sheet).queryByText(/cours du/)).toBeNull();
  });
});

describe("cours : changement de matière (D13) et suppression (D14)", () => {
  it("changer la matière d'un cours avec des devoirs liés : prévenu d'abord ; « Annuler » ne change rien ; confirmé : liens retirés, devoirs gardés", async () => {
    const { db, ids } = await device();
    renderPage(db);
    await openDetail(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Modifier le cours" }));
    let form = await screen.findByRole("form", { name: "Modifier le cours" });
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Matière" }), ids.french.id);
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    let dialog = await screen.findByRole("alertdialog", { name: "Changer la matière du cours de Mathématiques ?" });
    expect(dialog).toHaveAccessibleDescription("Devoirs liés à ce cours : 1. Ils restent dans tes devoirs, en Mathématiques, mais ne seront plus liés à ce cours, qui devient un cours de Français.");
    expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    form = await screen.findByRole("form", { name: "Modifier le cours" });
    expect(within(form).getByRole("combobox", { name: "Matière" })).toHaveValue(ids.french.id);
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).courseId).toBe(ids.mathsCourse.id);
    expect(must(await db.repositories.courses.get(ids.mathsCourse.id)).subjectId).toBe(ids.maths.id);
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Changer la matière" }));
    expect(await screen.findByText("Cours de Français modifié. Liens retirés : 1.")).toBeInTheDocument();
    const homework = must(await db.repositories.homework.get(ids.linkedHomework.id));
    expect(homework).toMatchObject({ subjectId: ids.maths.id, text: "Exercices 4 à 7 p. 52" });
    expect(homework).not.toHaveProperty("courseId");
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
    // « Annuler » : la matière ET le lien reviennent ; résultat annoncé
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText("Modification annulée. Liens rétablis : 1.")).toBeInTheDocument();
    expect(must(await db.repositories.courses.get(ids.mathsCourse.id)).subjectId).toBe(ids.maths.id);
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).courseId).toBe(ids.mathsCourse.id);
    const { section } = await openDetail(MATHS_MONDAY);
    expect(texts(section)).toEqual(["Exercices 4 à 7 p. 52"]);
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
  });

  /** Change la matière du cours de maths (lundi) en français, par l'interface. */
  async function changeMathsToFrench(frenchId: string) {
    await openDetail(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Modifier le cours" }));
    const form = await screen.findByRole("form", { name: "Modifier le cours" });
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Matière" }), frenchId);
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Changer la matière" }));
  }

  it("« Annuler » partiel : un devoir modifié entre-temps reste tel quel, sans lien ; le résultat le dit", async () => {
    const { db, ids } = await device();
    const second = await addHomework(db, { subjectId: ids.maths.id, text: "Deuxième", dueDate: d("2026-12-14"), priority: 2 }, ids.mathsCourse.id);
    renderPage(db);
    await changeMathsToFrench(ids.french.id);
    expect(await screen.findByText("Cours de Français modifié. Liens retirés : 2.")).toBeInTheDocument();
    const current = must(await db.repositories.homework.get(second.id));
    const edited = await db.repositories.homework.update(second.id, { text: "Deuxième, corrigé" }, { expectedRev: current.rev });
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText("Modification annulée. Liens rétablis : 1. Devoirs modifiés entre-temps, laissés tels quels sans lien : 1.")).toBeInTheDocument();
    expect(await db.repositories.homework.get(second.id)).toEqual(edited);
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).courseId).toBe(ids.mathsCourse.id);
    expect(must(await db.repositories.courses.get(ids.mathsCourse.id)).subjectId).toBe(ids.maths.id);
  });

  it("« Annuler » refusé (stockage plein) : message clair, rien n'est écrit", async () => {
    const { db, ids } = await device();
    renderPage(db);
    await changeMathsToFrench(ids.french.id);
    await screen.findByText("Cours de Français modifié. Liens retirés : 1.");
    vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect(must(await db.repositories.courses.get(ids.mathsCourse.id)).subjectId).toBe(ids.french.id);
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id))).not.toHaveProperty("courseId");
  });

  it("jour ET matière changés ensemble : message des deux ; « Annuler » rend tout, liens compris", async () => {
    const { db, ids } = await device();
    renderPage(db);
    await openDetail(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Modifier le cours" }));
    const form = await screen.findByRole("form", { name: "Modifier le cours" });
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Matière" }), ids.french.id);
    await userEvent.click(within(form).getByRole("radio", { name: "jeudi" }));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    await userEvent.click(within(await screen.findByRole("alertdialog", { name: /Changer la matière/ })).getByRole("button", { name: "Changer la matière" }));
    await userEvent.click(within(await screen.findByRole("alertdialog", { name: /Changer le jour/ })).getByRole("button", { name: "Changer le jour" }));
    expect(await screen.findByText("Cours de Français modifié. Retirés de l'ancien jour : 1. Liens retirés : 1.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText("Modification annulée. Liens rétablis : 1.")).toBeInTheDocument();
    const course = must(await db.repositories.courses.get(ids.mathsCourse.id));
    expect([course.weekday, course.subjectId]).toEqual([1, ids.maths.id]);
    expect(await db.repositories.courseExceptions.listByCourse(ids.mathsCourse.id)).toHaveLength(1);
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).courseId).toBe(ids.mathsCourse.id);
  });

  it("changement de matière confirmé mais refusé (stockage plein) : message dans le formulaire, rien n'est écrit", async () => {
    const { db, ids } = await device();
    renderPage(db);
    await openDetail(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Modifier le cours" }));
    const form = await screen.findByRole("form", { name: "Modifier le cours" });
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Matière" }), ids.french.id);
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    vi.spyOn(db.ctx.db.table("courses"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Changer la matière" }));
    expect(await within(await screen.findByRole("form", { name: "Modifier le cours" })).findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");
    expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).courseId).toBe(ids.mathsCourse.id);
    expect(must(await db.repositories.courses.get(ids.mathsCourse.id)).subjectId).toBe(ids.maths.id);
  });

  it("changer la matière d'un cours SANS devoir lié : aucun avertissement", async () => {
    const { db, ids } = await device();
    renderPage(db);
    await openDetail(FRENCH_TUESDAY, "Français");
    await userEvent.click(screen.getByRole("button", { name: "Modifier le cours" }));
    const form = await screen.findByRole("form", { name: "Modifier le cours" });
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Matière" }), ids.maths.id);
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Cours de Mathématiques modifié.")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // Aucun lien retiré : pas de « Annuler » (comportement d'avant inchangé)
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
  });

  it("supprimer le cours puis « Annuler » : le devoir reste, puis retrouve son lien et revient dans la fiche", async () => {
    const { db, ids } = await device();
    renderPage(db);
    await openDetail(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Supprimer le cours" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Supprimer" }));
    await screen.findByText("Cours de Mathématiques supprimé.");
    const kept = must(await db.repositories.homework.get(ids.linkedHomework.id));
    expect(kept).not.toHaveProperty("courseId");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect(must(await db.repositories.homework.get(ids.linkedHomework.id)).courseId).toBe(ids.mathsCourse.id));
    const { section } = await openDetail(MATHS_MONDAY);
    expect(texts(section)).toEqual(["Exercices 4 à 7 p. 52"]);
  });
});
