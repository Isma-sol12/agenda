/* =========================================================
   Feuille d'ajout et de modification d'un devoir (étape 3.4.3), avec la
   vraie base (fake-indexeddb) et une année réaliste : ajout complet,
   dates rapides tirées de l'horaire, date passée, modification,
   suppression annulable, abandon confirmé, erreurs sans perte de saisie.
   ========================================================= */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { must } from "../../../tests/fixtures/domain";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import type { ReadyDatabase } from "../../db/open";
import type { LocalDate } from "../../domain/schemas/common";
import { ToastProvider } from "../../ui/components/Toast";
import { addHomework } from "./actions";
import { dueSuggestions, MAX_HOMEWORK_TEXT, type DueSuggestion } from "./homework-form";
import { COUNTER_FROM, modeOf } from "./HomeworkForm";
import { HomeworkPage } from "./HomeworkPage";

/** Jeudi 3 décembre 2026, 10h00 (heure de l'appareil). */
const THURSDAY = new Date(2026, 11, 3, 10, 0);
const NOW = { date: "2026-12-03" as LocalDate, time: "10:00" as never };
const d = (s: string) => s as LocalDate;

afterEach(() => {
  vi.restoreAllMocks();
});

function renderWith(db: ReadyDatabase, path = "/homework") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DatabaseProvider opening={Promise.resolve(db)}>
        <ClockProvider now={() => THURSDAY}>
          <ToastProvider>
            <HomeworkPage />
          </ToastProvider>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

/** Année réaliste (maths le lundi, français le mardi) ; anglais archivé, avec un devoir. */
async function device() {
  const db = await openReady(testEnv());
  const ids = await fillSchoolYear(db);
  const english = await addHomework(db, { subjectId: ids.english.id, text: "Essay « My hero »", dueDate: d("2026-12-04"), priority: 2 });
  await db.repositories.subjects.archive(ids.english.id);
  return { db, ids, english };
}

const quota = () => new DOMException("plein", "QuotaExceededError");
const dialog = (name: string) => screen.findByRole("dialog", { name });
const live = async (db: ReadyDatabase) => (await db.repositories.homework.list()).filter((h) => h.deletedAt === undefined);
const nextCourseOf = async (db: ReadyDatabase, subjectId: string) => must((dueSuggestions(await db.readDataset(), subjectId, NOW) as DueSuggestion[]).find((s) => s.kind === "nextCourse"));

async function openNew() {
  await userEvent.click(await screen.findByRole("button", { name: "Ajouter un devoir" }));
  return dialog("Nouveau devoir");
}

describe("modeOf", () => {
  it("carte qui correspond à une date ; aucune sans date ; « Autre » sinon", () => {
    const s: DueSuggestion[] = [{ kind: "tomorrow", date: d("2026-12-04") }];
    expect(modeOf("", s)).toBeUndefined();
    expect(modeOf("2026-12-04", s)).toBe("tomorrow");
    expect(modeOf("2026-12-20", s)).toBe("other");
  });
});

describe("ajout", () => {
  it("matière, description, « Prochain cours » (horaire), priorité haute : enregistré, message, ligne dans la liste", async () => {
    const { db, ids } = await device();
    renderWith(db);
    const sheet = await openNew();
    // Rien n'est choisi à la place de l'élève ; l'anglais (archivé) n'est pas proposé
    const subjects = within(within(sheet).getByRole("group", { name: "Matière" }));
    expect(subjects.getAllByRole("radio").every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    expect(subjects.queryByRole("radio", { name: /Anglais/ })).toBeNull();
    // Pas de matière : pas de « Prochain cours »
    const due = () => within(within(sheet).getByRole("group", { name: "Pour le" }));
    expect(due().getAllByRole("radio").map((r) => r.closest("label")?.textContent)).toEqual(["DemainVe 4 déc.", "📅 Autrechoisir"]);

    await userEvent.click(subjects.getByRole("radio", { name: /Mathématiques/ }));
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Série 3,{enter}exercices 1 à 8");
    const next = await nextCourseOf(db, ids.maths.id);
    await userEvent.click(due().getByRole("radio", { name: /^Prochain cours/ }));
    expect(due().getByRole("radio", { name: /^Prochain cours/ }).closest("label")).toHaveTextContent("8h00");
    await userEvent.click(within(sheet).getByRole("radio", { name: "Haute" }));
    expect(within(sheet).getByRole("radio", { name: "Normale" })).not.toBeChecked();
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));

    expect(await screen.findByText("« Série 3, » ajouté.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    const added = must((await live(db)).find((h) => h.text.startsWith("Série 3")));
    expect(added).toMatchObject({ subjectId: ids.maths.id, text: "Série 3,\nexercices 1 à 8", dueDate: next.date, priority: 3 });
    expect(added.courseId).toBeUndefined();
    expect(await screen.findByText("Série 3, exercices 1 à 8", { normalizer: (s) => s.replace(/\s+/g, " ") })).toBeInTheDocument();
  });

  it("formulaire vide : erreurs à côté des champs, rien n'est écrit ; corrigées au fil de la saisie", async () => {
    const { db } = await device();
    const before = await live(db);
    renderWith(db);
    const sheet = await openNew();
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    expect(within(sheet).getByText("Choisis une matière.")).toBeInTheDocument();
    expect(within(sheet).getByText("Écris ce qu'il y a à faire.")).toBeInTheDocument();
    expect(within(sheet).getByText("Choisis une date limite valide.")).toBeInTheDocument();
    expect(within(sheet).getByRole("group", { name: "Matière" })).toHaveAttribute("aria-invalid", "true");
    expect(within(sheet).getByRole("textbox", { name: "À faire" })).toHaveAttribute("aria-invalid", "true");
    expect(await live(db)).toEqual(before);
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    expect(within(sheet).queryByText("Choisis une matière.")).toBeNull();
    await userEvent.click(within(sheet).getByRole("radio", { name: /^Demain/ }));
    expect(within(sheet).queryByText("Choisis une date limite valide.")).toBeNull();
    // Espaces seulement : toujours vide
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "   ");
    expect(within(sheet).getByText("Écris ce qu'il y a à faire.")).toBeInTheDocument();
  });

  it("liste filtrée sur une matière : elle est déjà choisie et le curseur est dans « À faire »", async () => {
    const { db, ids } = await device();
    renderWith(db, `/homework?subject=${ids.french.id}`);
    const sheet = await openNew();
    expect(within(sheet).getByRole("radio", { name: /Français/ })).toBeChecked();
    expect(within(sheet).getByRole("textbox", { name: "À faire" })).toHaveFocus();
  });

  it("filtre sur une matière archivée : elle n'est pas choisie pour un nouveau devoir", async () => {
    const { db, ids } = await device();
    renderWith(db, `/homework?subject=${ids.english.id}&status=all`);
    const sheet = await openNew();
    expect(within(sheet).getAllByRole("radio", { checked: true })).toEqual([within(sheet).getByRole("radio", { name: "Normale" })]);
  });

  it("« Prochain cours » suit la matière choisie ensuite ; sans cours connu, la date est à choisir de nouveau", async () => {
    const { db, ids } = await device();
    const option = await db.repositories.subjects.create({ customName: "Option sans cours", color: ids.maths.color, icon: ids.maths.icon, countsInGeneralAverage: false });
    renderWith(db);
    const sheet = await openNew();
    await userEvent.click(within(sheet).getByRole("radio", { name: /Mathématiques/ }));
    await userEvent.click(within(sheet).getByRole("radio", { name: /^Prochain cours/ }));
    const french = await nextCourseOf(db, ids.french.id);
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    expect(within(sheet).getByRole("radio", { name: /^Prochain cours/ })).toBeChecked();
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Rédaction");
    await userEvent.click(within(sheet).getByRole("radio", { name: /Option sans cours/ }));
    expect(within(sheet).queryByRole("radio", { name: /^Prochain cours/ })).toBeNull();
    expect(within(sheet).getAllByRole("radio", { name: /^Demain|Autre/ }).every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    // « Demain » choisi : changer de matière ne change plus la date
    await userEvent.click(within(sheet).getByRole("radio", { name: /^Demain/ }));
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    expect(within(sheet).getByRole("radio", { name: /^Demain/ })).toBeChecked();
    expect(within(sheet).getByRole("radio", { name: /^Prochain cours/ })).not.toBeChecked();
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    await screen.findByText("« Rédaction » ajouté.");
    expect((await live(db)).find((h) => h.text === "Rédaction")).toMatchObject({ subjectId: ids.french.id, dueDate: "2026-12-04" });
    expect(french.date).not.toBe("2026-12-04");
    expect(option.id).toBeDefined();
  });

  it("« Autre » : date au format suisse ; date passée acceptée avec un avertissement (classée « En retard »)", async () => {
    const { db, ids } = await device();
    renderWith(db);
    const sheet = await openNew();
    await userEvent.click(within(sheet).getByRole("radio", { name: /Mathématiques/ }));
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Corriger le test");
    await userEvent.click(within(sheet).getByRole("radio", { name: /Autre/ }));
    const field = within(sheet).getByRole("textbox", { name: "Date limite" });
    await userEvent.type(field, "31.02.2026");
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    expect(within(sheet).getByText("Choisis une date limite valide.")).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, "01.12.2026");
    expect(within(sheet).getByRole("status")).toHaveTextContent("déjà passée");
    expect(within(sheet).getByRole("radio", { name: /Autre/ }).closest("label")).toHaveTextContent("Ma 1 déc.");
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    await screen.findByText("« Corriger le test » ajouté.");
    expect((await live(db)).find((h) => h.text === "Corriger le test")).toMatchObject({ subjectId: ids.maths.id, dueDate: "2026-12-01", priority: 2 });
    const late = must((await screen.findByRole("heading", { level: 2, name: "En retard" })).closest("section"));
    expect(within(late).getByText("Corriger le test")).toBeInTheDocument();
  });

  it("description longue : compteur près de la limite, erreur au-delà ; rien n'est tronqué", async () => {
    const { db } = await device();
    renderWith(db);
    const sheet = await openNew();
    const text = within(sheet).getByRole("textbox", { name: "À faire" });
    fireEvent.change(text, { target: { value: "a".repeat(COUNTER_FROM - 1) } });
    expect(within(sheet).queryByText(/caractères$/)).toBeNull();
    fireEvent.change(text, { target: { value: "a".repeat(MAX_HOMEWORK_TEXT + 1) } });
    expect(within(sheet).getByText("501 / 500 caractères")).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    expect(within(sheet).getByText("La description est trop longue (500 caractères au plus).")).toBeInTheDocument();
    expect(text).toHaveValue("a".repeat(MAX_HOMEWORK_TEXT + 1));
  });

  it("stockage plein : message clair dans la feuille, saisie gardée ; réessayer enregistre", async () => {
    const { db, ids } = await device();
    renderWith(db);
    const sheet = await openNew();
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Lire p. 10");
    await userEvent.click(within(sheet).getByRole("radio", { name: /^Demain/ }));
    vi.spyOn(db.ctx.db.table("homework"), "add").mockRejectedValueOnce(quota());
    vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    expect(await within(sheet).findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect(within(sheet).getByRole("textbox", { name: "À faire" })).toHaveValue("Lire p. 10");
    expect((await live(db)).some((h) => h.text === "Lire p. 10")).toBe(false);
    vi.restoreAllMocks();
    await userEvent.click(within(sheet).getByRole("button", { name: "Ajouter le devoir" }));
    await screen.findByText("« Lire p. 10 » ajouté.");
    expect((await live(db)).filter((h) => h.text === "Lire p. 10")).toHaveLength(1);
    expect(ids.french.id).toBeDefined();
  });

  it("pendant l'enregistrement : feuille non fermable, champs désactivés, un seul envoi", async () => {
    const { db } = await device();
    renderWith(db);
    const sheet = await openNew();
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Une fois");
    await userEvent.click(within(sheet).getByRole("radio", { name: /^Demain/ }));
    let release: () => void = () => undefined;
    const create = db.repositories.homework.create.bind(db.repositories.homework);
    vi.spyOn(db.repositories.homework, "create").mockImplementationOnce(async (input) => {
      await new Promise<void>((resolve) => (release = resolve));
      return create(input);
    });
    const submit = within(sheet).getByRole("button", { name: "Ajouter le devoir" });
    fireEvent.submit(must(submit.closest("form")));
    fireEvent.submit(must(submit.closest("form")));
    await waitFor(() => expect(within(sheet).getByRole("textbox", { name: "À faire" })).toBeDisabled());
    fireEvent.keyDown(sheet, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Nouveau devoir" })).toBeInTheDocument();
    release();
    await screen.findByText("« Une fois » ajouté.");
    expect((await live(db)).filter((h) => h.text === "Une fois")).toHaveLength(1);
  });

  it("« Aucun devoir » : bouton « Ajouter un devoir » ; sans matière proposée, pas de bouton « ＋ »", async () => {
    const db = await openReady(testEnv());
    const ids = await fillSchoolYear(db);
    for (const h of [ids.linkedHomework, ids.frenchHomework]) await db.repositories.homework.remove(h.id);
    const view = renderWith(db);
    await screen.findByRole("heading", { level: 2, name: "Aucun devoir" });
    await openNew();
    view.unmount();
    await addHomework(db, { subjectId: ids.maths.id, text: "Reste", dueDate: d("2026-12-04"), priority: 2 });
    for (const s of [ids.maths, ids.french, ids.english]) await db.repositories.subjects.archive(s.id);
    renderWith(db);
    await screen.findByText("Reste");
    expect(screen.queryByRole("button", { name: "Ajouter un devoir" })).toBeNull();
  });
});

describe("abandon", () => {
  it("rien de saisi : « Annuler » ferme tout de suite", async () => {
    const { db } = await device();
    renderWith(db);
    const sheet = await openNew();
    await userEvent.click(within(sheet).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("saisie commencée : confirmation ; « Annuler » rend la saisie intacte ; « Abandonner » ne crée rien", async () => {
    const { db } = await device();
    const before = await live(db);
    renderWith(db);
    let sheet = await openNew();
    await userEvent.click(within(sheet).getByRole("radio", { name: /Français/ }));
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Brouillon");
    fireEvent.keyDown(sheet, { key: "Escape" });
    let confirm = await screen.findByRole("alertdialog", { name: "Abandonner ce devoir ?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Annuler" }));
    sheet = await dialog("Nouveau devoir");
    expect(within(sheet).getByRole("textbox", { name: "À faire" })).toHaveValue("Brouillon");
    expect(within(sheet).getByRole("radio", { name: /Français/ })).toBeChecked();
    await userEvent.click(within(sheet).getByRole("button", { name: "Annuler" }));
    confirm = await screen.findByRole("alertdialog", { name: "Abandonner ce devoir ?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Abandonner" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await live(db)).toEqual(before);
  });
});

describe("abandon d'une modification", () => {
  it("valeur changée : « Abandonner les modifications ? » ; le devoir reste tel qu'il était", async () => {
    const { db, ids } = await device();
    const before = must(await db.repositories.homework.get(ids.frenchHomework.id));
    renderWith(db);
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : Lire le chapitre 3/ }));
    const sheet = await dialog("Modifier le devoir");
    await userEvent.click(within(sheet).getByRole("radio", { name: "Haute" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Annuler" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Abandonner les modifications ?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Abandonner" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await db.repositories.homework.get(before.id)).toEqual(before);
  });
});

describe("modification", () => {
  it("toucher un devoir : valeurs reprises (date du cours reconnue) ; modifié, état « fait » et lien au cours gardés", async () => {
    const { db, ids } = await device();
    const linked = must(await db.repositories.homework.get(ids.linkedHomework.id));
    renderWith(db);
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : Exercices 4 à 7 p. 52/ }));
    const sheet = await dialog("Modifier le devoir");
    expect(within(sheet).getByRole("radio", { name: /Mathématiques/ })).toBeChecked();
    expect(within(sheet).getByRole("textbox", { name: "À faire" })).toHaveValue("Exercices 4 à 7 p. 52");
    // Focus sur la matière choisie (montrée même loin dans la ligne)
    expect(within(sheet).getByRole("radio", { name: /Mathématiques/ })).toHaveFocus();
    expect(within(sheet).getByRole("radio", { name: "Normale" })).toBeChecked();
    const next = await nextCourseOf(db, ids.maths.id);
    const expected = next.date === linked.dueDate ? /^Prochain cours/ : /Autre/;
    expect(within(sheet).getByRole("radio", { name: expected })).toBeChecked();
    await userEvent.clear(within(sheet).getByRole("textbox", { name: "À faire" }));
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), "Exercices 4 à 9 p. 52");
    await userEvent.click(within(sheet).getByRole("radio", { name: "Basse" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    await screen.findByText("« Exercices 4 à 9 p. 52 » modifié.");
    const saved = must(await db.repositories.homework.get(linked.id));
    expect(saved).toMatchObject({ text: "Exercices 4 à 9 p. 52", priority: 1, dueDate: linked.dueDate, courseId: linked.courseId, subjectId: ids.maths.id });
    expect(saved.rev).toBe(linked.rev + 1);
  });

  it("date sans carte : « Autre » choisie, date affichée ; aucun avertissement pour une date passée déjà enregistrée", async () => {
    const { db, ids } = await device();
    const old = await addHomework(db, { subjectId: ids.maths.id, text: "Ancien", dueDate: d("2026-11-20"), priority: 3 });
    renderWith(db);
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : Ancien/ }));
    const sheet = await dialog("Modifier le devoir");
    expect(within(sheet).getByRole("radio", { name: /Autre/ })).toBeChecked();
    expect(within(sheet).getByRole("textbox", { name: "Date limite" })).toHaveValue("20.11.2026");
    expect(within(sheet).getByRole("radio", { name: "Haute" })).toBeChecked();
    expect(within(sheet).queryByRole("status")).toBeNull();
    // Rien changé : « Annuler » ferme sans confirmation
    await userEvent.click(within(sheet).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await db.repositories.homework.get(old.id)).toEqual(old);
  });

  it("matière archivée : gardée pour ce devoir (signalée) ; changer de matière reste possible", async () => {
    const { db, ids, english } = await device();
    renderWith(db, "/homework?status=all");
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : Essay/ }));
    const sheet = await dialog("Modifier le devoir");
    expect(within(sheet).getByRole("radio", { name: /Anglais \(archivée\)/ })).toBeChecked();
    expect(within(sheet).getByRole("radio", { name: /^Demain/ })).toBeChecked();
    await userEvent.click(within(sheet).getByRole("radio", { name: "Haute" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    await screen.findByText("« Essay « My hero » » modifié.");
    expect(await db.repositories.homework.get(english.id)).toMatchObject({ subjectId: ids.english.id, priority: 3 });
  });

  it("devoir modifié dans un autre onglet pendant la saisie : message clair, rien n'est écrasé, saisie gardée", async () => {
    const { db, ids } = await device();
    renderWith(db);
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : Lire le chapitre 3/ }));
    const sheet = await dialog("Modifier le devoir");
    const current = must(await db.repositories.homework.get(ids.frenchHomework.id));
    await db.repositories.homework.update(current.id, { text: "Changé ailleurs" }, { expectedRev: current.rev });
    await userEvent.type(within(sheet).getByRole("textbox", { name: "À faire" }), " et 4");
    await userEvent.click(within(sheet).getByRole("button", { name: "Enregistrer" }));
    expect(await within(sheet).findByText(/modifié entre-temps/)).toBeInTheDocument();
    expect(within(sheet).getByRole("textbox", { name: "À faire" })).toHaveValue("Lire le chapitre 3 et 4");
    expect((await db.repositories.homework.get(current.id))?.text).toBe("Changé ailleurs");
  });
});

describe("suppression", () => {
  it("confirmation, message avec « Annuler » : le devoir revient tel qu'il était", async () => {
    const { db, ids } = await device();
    const before = must(await db.repositories.homework.get(ids.frenchHomework.id));
    renderWith(db);
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : Lire le chapitre 3/ }));
    const sheet = await dialog("Modifier le devoir");
    await userEvent.click(within(sheet).getByRole("button", { name: "Supprimer le devoir" }));
    let confirm = await screen.findByRole("alertdialog", { name: "Supprimer ce devoir ?" });
    expect(confirm).toHaveTextContent("« Lire le chapitre 3 » sera supprimé.");
    // Renoncer : retour à la feuille, rien n'est supprimé
    await userEvent.click(within(confirm).getByRole("button", { name: "Annuler" }));
    await userEvent.click(within(await dialog("Modifier le devoir")).getByRole("button", { name: "Supprimer le devoir" }));
    confirm = await screen.findByRole("alertdialog", { name: "Supprimer ce devoir ?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("« Lire le chapitre 3 » supprimé.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Lire le chapitre 3")).toBeNull());
    expect(await db.repositories.homework.get(before.id)).toBeUndefined();
    expect((await db.repositories.homework.getIncludingDeleted(before.id))?.deletedAt).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText("Lire le chapitre 3")).toBeInTheDocument();
    const restored = must(await db.repositories.homework.get(before.id));
    expect(restored).toMatchObject({ text: before.text, subjectId: before.subjectId, dueDate: before.dueDate, priority: before.priority });
    expect(restored.deletedAt).toBeUndefined();
  });

  it("échec de la suppression : message dans la feuille, devoir intact", async () => {
    const { db, ids } = await device();
    const before = must(await db.repositories.homework.get(ids.frenchHomework.id));
    renderWith(db);
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : Lire le chapitre 3/ }));
    await userEvent.click(within(await dialog("Modifier le devoir")).getByRole("button", { name: "Supprimer le devoir" }));
    vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Supprimer" }));
    const sheet = await dialog("Modifier le devoir");
    expect(within(sheet).getByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect(await db.repositories.homework.get(before.id)).toEqual(before);
  });

  it("« Annuler » refusé (devoir déjà restauré ailleurs) : message clair", async () => {
    const { db, ids } = await device();
    renderWith(db);
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : Lire le chapitre 3/ }));
    await userEvent.click(within(await dialog("Modifier le devoir")).getByRole("button", { name: "Supprimer le devoir" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Supprimer" }));
    await screen.findByText("« Lire le chapitre 3 » supprimé.");
    await db.repositories.homework.restore(ids.frenchHomework.id);
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/Erreur de la base locale|n'existe plus|pas valides/)).toBeInTheDocument();
  });
});
