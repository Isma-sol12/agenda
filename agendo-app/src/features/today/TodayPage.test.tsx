/* =========================================================
   Onglet Aujourd'hui, avec la vraie base (fake-indexeddb) : cours du
   moment, devoirs, épreuves (ajout, modification, suppression), états.
   Mardi 1er décembre 2026 dans l'année de test.
   ========================================================= */
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { hold } from "../../../tests/fixtures/hold";
import { draftOf, openReady, testEnv } from "../../../tests/fixtures/db";
import { make } from "../../../tests/fixtures/domain";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import { RepositoryError } from "../../db/errors";
import type { OpenResult, ReadyDatabase } from "../../db/open";
import { profileDraftOf } from "../setup/save";
import { ToastProvider } from "../../ui/components/Toast";
import { TodayHomework } from "./TodayHomework";
import { TodayPage } from "./TodayPage";

const at = (day: number, h: number, m = 0, month = 11) => new Date(2026, month, day, h, m);

function show(opening: Promise<OpenResult>, now = at(1, 9)) {
  return render(
    <MemoryRouter>
      <DatabaseProvider opening={opening}>
        <ClockProvider now={() => now}>
          <ToastProvider>
            <TodayPage />
          </ToastProvider>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

async function device() {
  const db = await openReady(testEnv());
  const ids = await fillSchoolYear(db);
  const add = (subjectId: string, start: string, end: string, weekday = 2) => db.repositories.courses.create(draftOf(make.course({ yearId: ids.year.id, subjectId, weekday, start, end, week: "AB" })));
  return { db, ids, add };
}

const title = (name: string) => screen.findByRole("heading", { level: 2, name });
const homework = (db: ReadyDatabase, o: Record<string, unknown>) => db.repositories.homework.create(draftOf(make.homework(o)));
const exam = (db: ReadyDatabase, o: Record<string, unknown>) => db.repositories.assessments.create(draftOf(make.assessment(o)));
const exams = (db: ReadyDatabase) => db.repositories.assessments.list();

describe("états", () => {
  it("ouverture, puis mode secours", async () => {
    const { unmount } = show(new Promise(() => undefined));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Aujourd'hui");
    expect(screen.getByText("Ouverture des données…")).toBeInTheDocument();
    unmount();
    show(Promise.resolve({ status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tes données ne peuvent pas être ouvertes");
  });

  it("lecture impossible, puis « Réessayer »", async () => {
    const { db } = await device();
    vi.spyOn(db, "readDataset").mockRejectedValueOnce(new Error("panne"));
    show(Promise.resolve(db));
    expect(await screen.findByRole("alert")).toHaveTextContent("La page n'a pas pu être lue.");
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Salut Léa" })).toBeInTheDocument();
  });

  it("aucune matière ni année : horaire à remplir, rien à ajouter, titre sans prénom", async () => {
    const db = await openReady(testEnv());
    show(Promise.resolve(db));
    expect(await title("Ton horaire est vide")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Aujourd'hui");
    expect(screen.getByRole("link", { name: "Remplir mon horaire" })).toHaveAttribute("href", "/schedule");
    expect(screen.getByText("Rien pour aujourd'hui ni pour demain.")).toBeInTheDocument();
    expect(screen.getByText("Aucune épreuve prévue.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("cours", () => {
  it("cours en cours en grand, puis le suivant seulement ; un cours annulé est sauté ; la fiche s'ouvre et se ferme", async () => {
    const { db, ids, add } = await device();
    await add(ids.english.id, "08:30", "09:15");
    const gone = await add(ids.maths.id, "09:20", "10:05");
    await db.repositories.courseExceptions.create(draftOf(make.courseException({ courseId: gone.id, date: "2026-12-01", kind: "cancelled" })));
    await add(ids.maths.id, "13:00", "13:45");
    show(Promise.resolve(db));
    const big = await screen.findByRole("button", { name: /^Anglais, 8h30–9h15/ });
    expect(screen.getByText("Mardi 1er décembre")).toBeInTheDocument();
    expect(big).toHaveTextContent("jusqu'à 9h15");
    expect(screen.getByRole("button", { name: /^Français, 10h15/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Mathématiques, / })).toBeNull();
    await userEvent.click(big);
    const sheet = screen.getByRole("dialog", { name: "Anglais" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Modifier le cours" }));
    expect(screen.getByRole("dialog", { name: "Modifier le cours" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["journée finie", at(1, 18), "Plus de cours aujourd'hui"],
    ["jour sans cours", at(2, 9), "Pas de cours aujourd'hui"],
    ["vacances", at(22, 9), "Vacances de Noël"],
    ["hors de l'année", at(1, 9, 0, 6), "Ce jour est en dehors de ton année scolaire."],
  ])("%s", async (_, now, text) => {
    const { db } = await device();
    show(Promise.resolve(db), now);
    expect(await title(text)).toBeInTheDocument();
  });
});

describe("devoirs", () => {
  it("aujourd'hui puis demain, important écrit ; « Fait » avec « Annuler » ; les autres jours n'y sont pas", async () => {
    const { db, ids } = await device();
    await homework(db, { subjectId: ids.maths.id, text: "Série 3", dueDate: "2026-12-02", priority: 3 });
    await homework(db, { subjectId: ids.french.id, text: "Chapitre 4", dueDate: "2026-12-01", priority: 2 });
    await homework(db, { subjectId: ids.french.id, text: "Hier", dueDate: "2026-11-30", priority: 2 });
    show(Promise.resolve(db));
    await screen.findByRole("checkbox", { name: "Fait : Chapitre 4" });
    expect(screen.getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual(["Fait : Chapitre 4", "Fait : Série 3"]);
    expect(screen.getByRole("button", { name: /Chapitre 4/ })).toHaveTextContent(/Pour aujourd'hui.*Français/);
    expect(screen.getByRole("button", { name: /Série 3/ })).toHaveTextContent(/Pour demain.*Important/);
    await userEvent.click(screen.getByRole("checkbox", { name: "Fait : Chapitre 4" }));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: "Fait : Chapitre 4" })).toBeNull());
    await userEvent.click(await screen.findByRole("button", { name: "Annuler" }));
    expect(await screen.findByRole("checkbox", { name: "Fait : Chapitre 4" })).toBeInTheDocument();
  });

  it("ajouter avec « + », modifier, supprimer, fermer", async () => {
    const { db } = await device();
    show(Promise.resolve(db));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter un devoir" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Ajouter un devoir" }));
    await userEvent.click(screen.getByRole("radio", { name: /Mathématiques/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "À faire" }), "Exercice 5");
    await userEvent.click(screen.getByRole("radio", { name: /^Demain/ }));
    await userEvent.click(screen.getByRole("button", { name: "Ajouter le devoir" }));
    expect(await screen.findByText("« Exercice 5 » ajouté.")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: /^Modifier : .*Exercice 5/ }));
    await userEvent.click(screen.getByRole("button", { name: "Supprimer le devoir" }));
    await userEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("« Exercice 5 » supprimé.")).toBeInTheDocument();
  });

  it("matière supprimée : le devoir reste lisible", () => {
    render(<ul><TodayHomework item={{ homework: make.homework({}), subject: undefined, due: "today" }} busy={false} onDone={vi.fn()} onEdit={vi.fn()} /></ul>);
    expect(screen.getByText("Matière supprimée")).toBeInTheDocument();
  });
});

describe("épreuves", () => {
  it("à venir seulement, la plus proche d'abord ; mois écrit si elle est loin ; matière archivée cachée", async () => {
    const { db, ids } = await device();
    await exam(db, { subjectId: ids.french.id, title: "Poésie", date: "2027-01-12" });
    await exam(db, { subjectId: ids.maths.id, title: "Passée", date: "2026-11-30" });
    await exam(db, { subjectId: ids.maths.id, title: "Fonctions", date: "2026-12-04" });
    await exam(db, { subjectId: ids.french.id, title: "Dictée", date: "2026-12-04" });
    await exam(db, { subjectId: ids.english.id, title: "Unité 5", date: "2026-12-03" });
    await db.repositories.subjects.archive(ids.english.id);
    show(Promise.resolve(db));
    await title("Prochaines épreuves");
    const names = screen.getAllByRole("button", { name: /^Modifier : / }).map((b) => b.textContent);
    expect(names).toEqual(["Modifier : Fonctions Mathématiques ven. 4", "Modifier : Dictée Français ven. 4", "Modifier : Épreuve Mathématiques jeu. 10", "Modifier : Poésie Français mar. 12 janv."]);
  });

  it("ajouter : erreurs, prochains cours proposés, sujet facultatif", async () => {
    const { db } = await device();
    show(Promise.resolve(db));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter une épreuve" }));
    const form = within(screen.getByRole("dialog", { name: "Nouvelle épreuve" }));
    await userEvent.click(form.getByRole("button", { name: "Ajouter" }));
    expect(form.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Choisis une matière.", "Choisis une date."]);
    await userEvent.click(form.getByRole("radio", { name: /Français/ }));
    expect(form.getByRole("alert")).toHaveTextContent("Choisis une date.");
    expect(form.getAllByRole("radio", { name: /déc\.|janv\./ })).toHaveLength(3);
    await userEvent.click(form.getByRole("radio", { name: "Autre date" }));
    await userEvent.type(form.getByRole("textbox", { name: "Autre date" }), "30.11.2026");
    expect(form.getByRole("alert")).toHaveTextContent("Cette date est déjà passée.");
    await userEvent.click(form.getByRole("radio", { name: "mar. 8 déc." }));
    await userEvent.click(form.getByRole("button", { name: "Ajouter" }));
    expect(await screen.findByText("Épreuve ajoutée")).toBeInTheDocument();
    expect((await exams(db)).find((a) => a.date === "2026-12-08")).toMatchObject({ kind: "test", weight: 100, revisionItems: [] });
  });

  it("matière sans cours dans l'horaire : date à taper, aucun jour inventé ; sujet enregistré", async () => {
    const { db, ids } = await device();
    show(Promise.resolve(db));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter une épreuve" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Date" }), "09.12.2026");
    await userEvent.type(screen.getByRole("textbox", { name: "Sujet, si tu veux" }), " Unité 5 ");
    await userEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choisis une matière.");
    await userEvent.click(screen.getByRole("radio", { name: /Anglais/ }));
    expect(screen.queryByRole("radio", { name: "Autre date" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(await screen.findByText("Épreuve ajoutée")).toBeInTheDocument();
    expect((await exams(db)).find((a) => a.subjectId === ids.english.id)).toMatchObject({ title: "Unité 5", date: "2026-12-09" });
  });

  it("modifier, puis supprimer en maintenant, et « Annuler »", async () => {
    const { db, ids } = await device();
    show(Promise.resolve(db));
    const row = () => screen.findByRole("button", { name: /^Modifier : .*jeu\. 10$/ });
    await userEvent.click(await row());
    await userEvent.type(screen.getByRole("textbox", { name: "Sujet, si tu veux" }), "Vecteurs");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Épreuve modifiée")).toBeInTheDocument();
    expect(await db.repositories.assessments.get(ids.test.id)).toMatchObject({ title: "Vecteurs" });
    await waitFor(async () => expect(await row()).toHaveTextContent("Vecteurs"));

    await userEvent.click(await row());
    await hold(screen.getByRole("button", { name: "Maintenir pour supprimer" }));
    expect(await screen.findByText("Épreuve supprimée")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Vecteurs/ })).toBeNull());
    vi.spyOn(db.repositories.assessments, "restore").mockRejectedValueOnce(new Error("panne"));
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/^Erreur de la base locale/)).toBeInTheDocument();
  });

  it("« Annuler » après une suppression remet l'épreuve", async () => {
    const { db } = await device();
    show(Promise.resolve(db));
    await userEvent.click(await screen.findByRole("button", { name: /jeu\. 10$/ }));
    await hold(screen.getByRole("button", { name: "Maintenir pour supprimer" }));
    await screen.findByText("Épreuve supprimée");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByRole("button", { name: /jeu\. 10$/ })).toBeInTheDocument();
  });

  it("fermer : sans changement, directement ; sinon confirmation, saisie gardée si on revient", async () => {
    const { db } = await device();
    show(Promise.resolve(db));
    for (const [open, discard] of [[/^Ajouter une épreuve$/, "Abandonner cette épreuve ?"], [/jeu\. 10$/, "Abandonner les modifications ?"]] as const) {
      await userEvent.click(await screen.findByRole("button", { name: open }));
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: open }));
      await userEvent.type(screen.getByRole("textbox", { name: "Sujet, si tu veux" }), "abc");
      await userEvent.keyboard("{Escape}");
      await userEvent.click(within(screen.getByRole("alertdialog", { name: discard })).getByRole("button", { name: "Annuler" }));
      expect(screen.getByRole("textbox", { name: "Sujet, si tu veux" })).toHaveValue("abc");
      await userEvent.keyboard("{Escape}");
      await userEvent.click(screen.getByRole("button", { name: "Abandonner" }));
      expect(screen.queryByRole("alertdialog")).toBeNull();
    }
  });

  it("modifiée entre-temps : rien n'est écrasé, la saisie reste", async () => {
    const { db } = await device();
    show(Promise.resolve(db));
    await userEvent.click(await screen.findByRole("button", { name: /jeu\. 10$/ }));
    vi.spyOn(db.repositories.assessments, "update").mockRejectedValueOnce(new RepositoryError("conflict", "x"));
    await userEvent.type(screen.getByRole("textbox", { name: "Sujet, si tu veux" }), "abc");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cette épreuve a été modifiée ou supprimée entre-temps");
    expect(screen.getByRole("textbox", { name: "Sujet, si tu veux" })).toHaveValue("abc");
  });
});

it("prénom changé : le titre suit", async () => {
  const { db } = await device();
  show(Promise.resolve(db));
  await screen.findByRole("heading", { level: 1, name: "Salut Léa" });
  const profile = await db.repositories.profile.get();
  await db.repositories.profile.save({ ...profileDraftOf(profile as NonNullable<typeof profile>), firstName: "Noé" });
  expect(await screen.findByRole("heading", { level: 1, name: "Salut Noé" })).toBeInTheDocument();
});
