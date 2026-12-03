/* =========================================================
   Onglet Horaire (étape 3.3), avec la vraie base (fake-indexeddb) et
   une année réaliste : états, vues semaine et jour, navigation et
   balayage, fiche d'un cours, annulé / déplacé / rétabli un jour
   précis, ajout, modification, suppression et « Annuler », semaine
   A/B inconnue puis choisie, stockage plein, passage de minuit.
   ========================================================= */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { openReady, seed, testEnv } from "../../../tests/fixtures/db";
import { make, must } from "../../../tests/fixtures/domain";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import { RepositoryError } from "../../db/errors";
import type { OpenResult } from "../../db/open";
import { emptyDataset } from "../../domain/dataset";
import { ToastProvider } from "../../ui/components/Toast";
import { profileDraftOf } from "../setup/save";
import { SchedulePage } from "./SchedulePage";

/** Lundi 30 novembre 2026, 8h20 (heure de l'appareil). */
const MONDAY = new Date(2026, 10, 30, 8, 20);

afterEach(() => {
  vi.restoreAllMocks();
});

function renderWith(opening: Promise<OpenResult>, now: () => Date = () => MONDAY, path = "/schedule") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DatabaseProvider opening={opening}>
        <ClockProvider now={now}>
          <ToastProvider>
            <SchedulePage />
          </ToastProvider>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

async function device() {
  const env = testEnv();
  const db = await openReady(env);
  const ids = await fillSchoolYear(db);
  return { env, db, ids };
}

const course = (name: RegExp) => screen.findByRole("button", { name });
const MATHS_MONDAY = /^Mathématiques\b.*, lundi 30 nov\.$/;
const FRENCH_TUESDAY = /^Français\b.*, mardi 1 déc\.$/;
const quota = () => new DOMException("plein", "QuotaExceededError");

describe("états", () => {
  it("ouverture de la base", () => {
    renderWith(new Promise(() => undefined));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Horaire");
    expect(screen.getByText("Ouverture des données…")).toHaveAttribute("role", "status");
  });

  it("mode secours : message clair, aucun bouton d'ajout", async () => {
    const rescue = { status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() } as const;
    renderWith(Promise.resolve(rescue));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tes données ne peuvent pas être ouvertes");
    expect(screen.queryByRole("button", { name: "Ajouter un cours" })).toBeNull();
  });

  it("chargement, puis erreur de lecture : message et « Réessayer »", async () => {
    const { db } = await device();
    const read = vi.spyOn(db, "readDataset").mockRejectedValueOnce(new Error("panne"));
    renderWith(Promise.resolve(db));
    expect(await screen.findByRole("alert")).toHaveTextContent("L'horaire n'a pas pu être lu.");
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await course(MATHS_MONDAY)).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("aucune année scolaire : lien vers les réglages, pas d'ajout", async () => {
    const db = await openReady(testEnv());
    renderWith(Promise.resolve(db));
    expect(await screen.findByRole("heading", { name: "Aucune année scolaire" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ouvrir les réglages" })).toHaveAttribute("href", "/settings");
    expect(screen.queryByRole("button", { name: "Ajouter un cours" })).toBeNull();
  });

  it("aucune matière : lien vers les matières", async () => {
    const db = await openReady(testEnv());
    await seed(db.ctx.db, { ...emptyDataset(), years: [make.year()] });
    renderWith(Promise.resolve(db));
    expect(await screen.findByRole("heading", { name: "Aucune matière pour l'instant" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajouter mes matières" })).toHaveAttribute("href", "/subjects");
  });

  it("horaire vide : rien n'est inventé, bouton d'ajout", async () => {
    const db = await openReady(testEnv());
    await seed(db.ctx.db, { ...emptyDataset(), years: [make.year()], subjects: [make.subject()] });
    renderWith(Promise.resolve(db));
    expect(await screen.findByRole("heading", { name: "Ton horaire est vide" })).toBeInTheDocument();
    expect(screen.getByText(/ne remplit jamais l'horaire à ta place/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Ajouter un cours" })).toHaveLength(2);
    expect(screen.queryByRole("list", { name: "À vérifier" })).toBeNull();
  });
});

describe("vue semaine", () => {
  it("lundi à vendredi ; cours annulé et cours A/B d'une semaine inconnue signalés en toutes lettres", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    const maths = await course(MATHS_MONDAY);
    expect(maths).toHaveAccessibleName("Mathématiques B204 A?, 8h00–8h45, Mme Keller, Annulé, A? semaine inconnue, lundi 30 nov.");
    expect(await course(FRENCH_TUESDAY)).toHaveAccessibleName("Français B?, 10h15–11h00, B? semaine inconnue, mardi 1 déc.");
    expect(screen.getAllByRole("region").flatMap((r) => r.getAttribute("aria-label") ?? [])).toEqual(["lundi 30 nov.", "mardi 1 déc.", "mercredi 2 déc.", "jeudi 3 déc.", "vendredi 4 déc."]);
    expect(screen.getByText("30 nov. – 4 déc.")).toBeInTheDocument();
    expect(screen.getByText("semaine 49")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" })).toBeInTheDocument();
    const notices = screen.getByRole("list", { name: "À vérifier" });
    expect(notices).toHaveTextContent("Agendo ne sait pas si cette semaine est une semaine A ou B");
    // Plages vérifiées (André-Chavanne) : aucun avertissement à leur sujet
    expect(notices).not.toHaveTextContent("plages horaires");
    expect(screen.getByRole("button", { name: "Semaine" })).toHaveAttribute("aria-pressed", "true");
  });

  it("flèches, « Revenir à aujourd'hui », vacances saisies", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await course(MATHS_MONDAY);
    expect(screen.queryByRole("button", { name: "Revenir à aujourd'hui" })).toBeNull();
    for (let i = 0; i < 3; i++) await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(screen.getByText("21 déc. – 25 déc.")).toBeInTheDocument();
    expect(screen.getAllByText("Vacances")).toHaveLength(5);
    await userEvent.click(screen.getByRole("button", { name: "Semaine précédente" }));
    expect(screen.getByText("14 déc. – 18 déc.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Revenir à aujourd'hui" }));
    expect(screen.getByText("30 nov. – 4 déc.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revenir à aujourd'hui" })).toBeNull();
  });

  it("balayage horizontal : semaine suivante ou précédente ; un geste vertical ne change rien", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    const zone = (await screen.findByRole("region", { name: "lundi 30 nov." })).closest("div[class]")?.parentElement?.parentElement as HTMLElement;
    const swipe = (fromX: number, toX: number, toY = 100) => {
      fireEvent.touchStart(zone, { touches: [{ clientX: fromX, clientY: 100 }] });
      fireEvent.touchEnd(zone, { changedTouches: [{ clientX: toX, clientY: toY }] });
    };
    swipe(300, 100);
    expect(screen.getByText("7 déc. – 11 déc.")).toBeInTheDocument();
    swipe(100, 300);
    expect(screen.getByText("30 nov. – 4 déc.")).toBeInTheDocument();
    swipe(300, 260); // trop court
    swipe(300, 200, 400); // vertical
    fireEvent.touchStart(zone, { touches: [] });
    fireEvent.touchEnd(zone, { changedTouches: [{ clientX: 0, clientY: 0 }] });
    fireEvent.touchEnd(zone, { changedTouches: [] });
    expect(screen.getByText("30 nov. – 4 déc.")).toBeInTheDocument();
  });

  it("hors de l'année scolaire : semaine sans cours, sans faux cadre « vide »", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db), () => new Date(2027, 6, 5, 9, 0));
    await screen.findByText("5 juil. – 9 juil.");
    expect(screen.queryByRole("button", { name: /^Mathématiques/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Jour" }));
    expect(screen.getByText("Ce jour est en dehors de ton année scolaire.")).toBeInTheDocument();
  });
});

describe("vue jour", () => {
  it("bande des jours, cours détaillés, jour sans cours, vacances, jour suivant", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db), () => MONDAY, "/schedule?view=day");
    expect(await screen.findByRole("heading", { name: "lundi 30 nov." })).toBeInTheDocument();
    const today = screen.getByRole("button", { name: "Lu 30 (lundi 30 nov.)" });
    expect(today).toHaveAttribute("aria-current", "date");
    expect(today).toHaveAttribute("aria-pressed", "true");
    const maths = await course(MATHS_MONDAY);
    expect(maths).toHaveTextContent("8h00–8h45 · B204 · Mme Keller");
    expect(maths).toHaveTextContent("Annulé");
    // Le seul cours en cours est annulé : la ligne « maintenant » est montrée
    expect(screen.getByText("Maintenant · 8h20")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ma 1 (mardi 1 déc.)" }));
    expect(screen.getByRole("heading", { name: "mardi 1 déc." })).toBeInTheDocument();
    expect(await course(FRENCH_TUESDAY)).toHaveTextContent("B? semaine inconnue");
    await userEvent.click(screen.getByRole("button", { name: "Jour suivant" }));
    expect(screen.getByText("Pas de cours ce jour-là.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Jour précédent" }));
    await userEvent.click(screen.getByRole("button", { name: "Jour précédent" }));
    expect(screen.getByRole("heading", { name: "lundi 30 nov." })).toBeInTheDocument();
    // Dimanche n'est pas montré (aucun cours) : la vue jour d'une date de week-end montre lundi
    await userEvent.click(screen.getByRole("button", { name: "Semaine" }));
    await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    await userEvent.click(screen.getByRole("button", { name: "Jour" }));
    expect(screen.getByText("Vacances : Vacances de Noël. Aucun cours.")).toBeInTheDocument();
  });

  it("pauses entre deux cours, « En cours » et ligne « maintenant » entre deux cours", async () => {
    const { db, ids } = await device();
    await db.repositories.settings.save({ ...must(await db.repositories.settings.get()), weekAReference: "2026-11-23" as never });
    await db.repositories.courses.create({ yearId: ids.year.id, subjectId: ids.english.id, weekday: 2, start: "08:15" as never, end: "09:50" as never, week: "AB", source: "manual" });
    await db.repositories.courses.create({ yearId: ids.year.id, subjectId: ids.english.id, weekday: 2, start: "12:00" as never, end: "12:45" as never, week: "AB", source: "manual" });
    renderWith(Promise.resolve(db), () => new Date(2026, 11, 1, 9, 0), "/schedule?view=day");
    expect(await screen.findByRole("button", { name: /^Anglais, 8h15–9h50, En cours, mardi 1 déc\.$/ })).toBeInTheDocument();
    expect(screen.getByText("Pause · 25 min")).toBeInTheDocument();
    expect(screen.getByText("Pause · 60 min")).toBeInTheDocument();
    expect(screen.queryByText(/^Maintenant/)).toBeNull();
    // Semaine B connue : le cours de français (semaine B) n'est plus incertain
    expect(screen.getByRole("button", { name: /^Français, 10h15–11h00, mardi 1 déc\.$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semaine B : choisir la semaine A ou B" })).toBeInTheDocument();
  });

  it("après le dernier cours : ligne « maintenant » à la fin", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db), () => new Date(2026, 11, 1, 16, 5), "/schedule?view=day");
    const list = (await course(FRENCH_TUESDAY)).closest("ol") as HTMLElement;
    expect(within(list).getAllByRole("listitem").at(-1)).toHaveTextContent("Maintenant · 16h05");
  });
});

describe("passage de minuit", () => {
  it("l'horaire passe seul au jour suivant ; une date choisie par l'élève est gardée", async () => {
    const { db } = await device();
    let now = new Date(2026, 10, 30, 23, 59);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    renderWith(Promise.resolve(db), () => now, "/schedule?view=day");
    expect(await screen.findByRole("heading", { name: "lundi 30 nov." })).toBeInTheDocument();
    now = new Date(2026, 11, 1, 0, 0);
    act(() => {
      fireEvent.focus(window);
    });
    expect(await screen.findByRole("heading", { name: "mardi 1 déc." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ma 1 (mardi 1 déc.)" })).toHaveAttribute("aria-current", "date");
    // Choix de l'élève (jeudi), puis minuit suivant : jeudi reste affiché
    await userEvent.click(screen.getByRole("button", { name: "Je 3 (jeudi 3 déc.)" }));
    now = new Date(2026, 11, 2, 0, 0);
    act(() => {
      fireEvent.focus(window);
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Me 2 (mercredi 2 déc.)" })).toHaveAttribute("aria-current", "date"));
    expect(screen.getByRole("heading", { name: "jeudi 3 déc." })).toBeInTheDocument();
  });
});

describe("fiche d'un cours et exceptions d'un jour", () => {
  it("fiche : salle, enseignant, horaire, plages, semaine ; rétablir un cours annulé ce jour-là", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(MATHS_MONDAY));
    const sheet = await screen.findByRole("dialog", { name: "Mathématiques" });
    expect(sheet).toHaveTextContent("lundi · Semaine A");
    expect(within(sheet).getByText("B204")).toBeInTheDocument();
    expect(within(sheet).getByText("Mme Keller")).toBeInTheDocument();
    expect(within(sheet).getByText("8h00–8h45")).toBeInTheDocument();
    expect(within(sheet).getByText("Aucun autre cours")).toBeInTheDocument();
    expect(sheet).toHaveTextContent("Agendo ne sait pas si cette semaine est A ou B");
    expect(within(sheet).getByRole("status")).toHaveTextContent("Ce jour-là, le cours est annulé.");
    await userEvent.click(within(sheet).getByRole("button", { name: "Rétablir le cours ce jour-là" }));
    expect(await within(sheet).findByText("Cours rétabli le 30.11.2026.")).toBeInTheDocument();
    expect(await db.repositories.courseExceptions.get(ids.cancelled.id)).toBeUndefined();
    await userEvent.click(within(sheet).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((await course(MATHS_MONDAY)).getAttribute("aria-label")).not.toContain("Annulé");
  });

  it("annulé un jour précis ; plages reconnues (H…) ; autres cours de la matière", async () => {
    const { db, ids } = await device();
    await db.repositories.courses.create({ yearId: ids.year.id, subjectId: ids.french.id, weekday: 4, start: "08:15" as never, end: "09:00" as never, week: "AB", source: "manual" });
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(FRENCH_TUESDAY));
    const sheet = await screen.findByRole("dialog", { name: "Français" });
    expect(within(sheet).getByText("Je 8h15")).toBeInTheDocument();
    expect(within(sheet).getAllByText("Non renseigné")).toHaveLength(2); // ni salle ni enseignant
    await userEvent.click(within(sheet).getByRole("button", { name: "Annulé ce jour-là" }));
    expect(await within(sheet).findByText("Cours annulé le 01.12.2026.")).toBeInTheDocument();
    const exceptions = await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id);
    expect(exceptions.map((e) => [e.date, e.kind])).toEqual([["2026-12-01", "cancelled"]]);
    await userEvent.click(within(sheet).getByRole("button", { name: "Fermer" }));
    expect((await course(FRENCH_TUESDAY)).getAttribute("aria-label")).toContain("Annulé");
    // Le jeudi : plage H1 reconnue
    await userEvent.click(await course(/^Français\b.*, jeudi 3 déc\.$/));
    expect(await screen.findByRole("dialog", { name: "Français" })).toHaveTextContent("jeudi · H1 · Toutes les semaines");
  });

  it("annulation refusée (stockage plein) : message clair, rien d'écrit", async () => {
    const { db, ids } = await device();
    vi.spyOn(db.ctx.db.table("courseExceptions"), "add").mockRejectedValueOnce(quota());
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(FRENCH_TUESDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Annulé ce jour-là" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("L'espace de stockage est plein : rien n'a été enregistré.");
    expect(await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id)).toEqual([]);
  });

  it("déplacé ce jour-là : nouvel horaire et salle ; refus si rien ne change ; stockage plein", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(FRENCH_TUESDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Déplacé ce jour-là…" }));
    const form = await screen.findByRole("form", { name: "Français : déplacé le 01.12.2026" });
    expect(form).toHaveTextContent("Seulement ce jour-là ; d'habitude : 10h15–11h00.");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Indique un nouvel horaire ou une nouvelle salle.");
    await userEvent.type(within(form).getByRole("textbox", { name: "Nouveau début" }), "13h30");
    await userEvent.type(within(form).getByRole("textbox", { name: "Nouvelle fin" }), "14h15");
    await userEvent.type(within(form).getByRole("textbox", { name: "Nouvelle salle" }), "B104");
    const spy = vi.spyOn(db.ctx.db.table("courseExceptions"), "add").mockRejectedValueOnce(quota());
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");
    expect(within(form).getByRole("textbox", { name: "Nouvelle salle" })).toHaveValue("B104");
    spy.mockRestore();
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Cours de Français déplacé.")).toBeInTheDocument();
    expect(await course(/^Français B104 B\?, 13h30–14h15, Déplacé/)).toBeInTheDocument();
    const [moved] = await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id);
    expect(moved).toMatchObject({ kind: "moved", date: "2026-12-01", newStart: "13:30", newEnd: "14:15", newRoom: "B104" });
  });

  it("feuille de déplacement : « Annuler » la ferme sans rien écrire", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(FRENCH_TUESDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Déplacé ce jour-là…" }));
    await userEvent.click(within(await screen.findByRole("form")).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id)).toEqual([]);
  });
});

describe("ajouter, modifier, supprimer un cours", () => {
  it("ajout sur des plages : contrôle des champs, salle et enseignant repris de la matière, enregistré", async () => {
    const { db, ids } = await device();
    await db.repositories.subjects.update(ids.english.id, { room: "BE05", teacherId: ids.teacher.id });
    renderWith(Promise.resolve(db));
    await course(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Ajouter un cours" }));
    const form = await screen.findByRole("form", { name: "Nouveau cours" });
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByText("Choisis la matière.")).toBeInTheDocument();
    expect(within(form).getByText("Choisis le jour.")).toBeInTheDocument();
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Matière" }), "🇬🇧 Anglais");
    expect(within(form).getByRole("textbox", { name: "Salle" })).toHaveValue("BE05");
    expect(within(form).getByLabelText("Enseignant·e")).toHaveValue("Mme Keller");
    await userEvent.click(within(form).getByRole("radio", { name: "mercredi" }));
    expect(within(form).getByRole("radio", { name: "Plages H1, H2…" })).toBeChecked();
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "De la plage" }), "H3");
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "À la plage" }), "H4");
    await userEvent.click(within(form).getByRole("radio", { name: "Semaine B" }));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Cours de Anglais ajouté.")).toBeInTheDocument();
    const courses = await db.repositories.courses.listBySubject(ids.english.id);
    expect(courses).toMatchObject([{ weekday: 3, start: "10:10", end: "11:45", slotNames: ["H3", "H4"], week: "B", room: "BE05", teacherId: ids.teacher.id, yearId: ids.year.id }]);
    expect(await course(/^Anglais BE05 B\?, 10h10–11h45, Mme Keller, B\? semaine inconnue, mercredi 2 déc\.$/)).toBeInTheDocument();
  });

  it("heures libres ; cours au même moment signalé sans bloquer ; stockage plein : saisie gardée", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db), () => MONDAY, "/schedule?view=day");
    await course(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Ajouter un cours" }));
    const form = await screen.findByRole("form", { name: "Nouveau cours" });
    // Vue jour : le jour affiché est proposé
    expect(within(form).getByRole("radio", { name: "lundi" })).toBeChecked();
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Matière" }), "📖 Français");
    await userEvent.click(within(form).getByRole("radio", { name: "Heures libres" }));
    await userEvent.type(within(form).getByRole("textbox", { name: "Début" }), "8h30");
    await userEvent.type(within(form).getByRole("textbox", { name: "Fin" }), "9h");
    expect(within(form).getByRole("status")).toHaveTextContent("Attention : au même moment que Mathématiques 8h00–8h45.");
    const spy = vi.spyOn(db.ctx.db.table("courses"), "add").mockRejectedValueOnce(quota());
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("L'espace de stockage est plein : rien n'a été enregistré.");
    expect(within(form).getByRole("textbox", { name: "Début" })).toHaveValue("8h30");
    expect(await db.repositories.courses.listBySubject(ids.french.id)).toHaveLength(1);
    spy.mockRestore();
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Cours de Français ajouté.")).toBeInTheDocument();
    expect((await db.repositories.courses.listBySubject(ids.french.id)).map((c) => [c.weekday, c.start, c.end, c.slotNames])).toContainEqual([1, "08:30", "09:00", undefined]);
  });

  it("modification : formulaire prérempli ; matière archivée depuis toujours proposée ; « Annuler » ferme", async () => {
    const { db, ids } = await device();
    await db.repositories.subjects.archive(ids.maths.id);
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(MATHS_MONDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Modifier le cours" }));
    const form = await screen.findByRole("form", { name: "Modifier le cours" });
    expect(within(form).getByRole("combobox", { name: "Matière" })).toHaveValue(ids.maths.id);
    expect(within(form).getByRole("radio", { name: "Heures libres" })).toBeChecked();
    expect(within(form).getByRole("textbox", { name: "Début" })).toHaveValue("8h00");
    expect(within(form).getByRole("radio", { name: "Semaine A" })).toBeChecked();
    const room = within(form).getByRole("textbox", { name: "Salle" });
    await userEvent.clear(room);
    await userEvent.type(room, "D305");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Cours de Mathématiques modifié.")).toBeInTheDocument();
    expect((await db.repositories.courses.get(ids.mathsCourse.id))?.room).toBe("D305");
    await userEvent.click(await course(/^Mathématiques D305 A\?, 8h00–8h45/));
    await userEvent.click(await screen.findByRole("button", { name: "Modifier le cours" }));
    await userEvent.click(within(await screen.findByRole("form")).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("suppression confirmée, puis « Annuler » : le cours et son annulation reviennent", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(MATHS_MONDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Supprimer le cours" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Supprimer le cours de Mathématiques ?" });
    expect(dialog).toHaveTextContent("Les devoirs liés sont gardés.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("Cours de Mathématiques supprimé.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: MATHS_MONDAY })).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await course(MATHS_MONDAY)).toHaveAccessibleName(/Annulé/);
    expect(await db.repositories.courseExceptions.get(ids.cancelled.id)).toBeDefined();
  });

  it("suppression ou rétablissement refusés : message clair", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    const remove = vi.spyOn(db.repositories.courses, "remove").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await userEvent.click(await course(MATHS_MONDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Supprimer le cours" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect(remove).toHaveBeenCalledOnce();
    // Nouvelle tentative réussie, mais « Annuler » échoue
    vi.spyOn(db.repositories.courses, "restore").mockRejectedValueOnce(new RepositoryError("conflict", "x"));
    await userEvent.click(await course(MATHS_MONDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Supprimer le cours" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Supprimer" }));
    await screen.findByText("Cours de Mathématiques supprimé.");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/modifié entre-temps/)).toBeInTheDocument();
  });

  it("dialogue de suppression : « Annuler » le ferme", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(MATHS_MONDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Supprimer le cours" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});

describe("semaine A/B", () => {
  it("inconnue → « cette semaine est A » : plus de « ? », le cours B disparaît ; puis « Je ne sais pas »", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await course(FRENCH_TUESDAY);
    await userEvent.click(screen.getByRole("button", { name: "Choisir la semaine A ou B" }));
    const sheet = await screen.findByRole("dialog", { name: "Semaine A ou B ?" });
    expect(sheet).toHaveTextContent("La semaine du 30 nov. – 4 déc. est :");
    expect(sheet).toHaveTextContent("pas encore indiquée");
    await userEvent.click(within(sheet).getByRole("button", { name: "Une semaine A" }));
    expect(await screen.findByText("Semaine A/B enregistrée.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Semaine A : choisir la semaine A ou B" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "À vérifier" })).toBeNull();
    expect(screen.queryByRole("button", { name: FRENCH_TUESDAY })).toBeNull();
    expect(await course(MATHS_MONDAY)).toHaveAccessibleName("Mathématiques B204, 8h00–8h45, Mme Keller, Annulé, lundi 30 nov.");
    // Semaine suivante : semaine B
    await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(screen.getByRole("button", { name: "Semaine B : choisir la semaine A ou B" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Semaine B : choisir la semaine A ou B" }));
    const again = await screen.findByRole("dialog", { name: "Semaine A ou B ?" });
    expect(again).toHaveTextContent("Cette semaine : semaine B.");
    await userEvent.click(within(again).getByRole("button", { name: "Je ne sais pas" }));
    expect(await screen.findByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" })).toBeInTheDocument();
  });

  it("enregistrement refusé : message, la feuille reste ouverte", async () => {
    const { db } = await device();
    vi.spyOn(db.repositories.settings, "save").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    renderWith(Promise.resolve(db));
    await course(FRENCH_TUESDAY);
    await userEvent.click(screen.getByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" }));
    const sheet = await screen.findByRole("dialog", { name: "Semaine A ou B ?" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Une semaine B" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");
    expect((await db.repositories.settings.get())?.weekAReference).toBeUndefined();
  });
});

describe("plages non vérifiées", () => {
  it("école dont les plages sont à confirmer : signalé dans l'horaire et dans le formulaire", async () => {
    const { db } = await device();
    const profile = must(await db.repositories.profile.get());
    await db.repositories.profile.save({ ...profileDraftOf(profile), schoolKey: "voltaire" });
    renderWith(Promise.resolve(db));
    const notices = await screen.findByRole("list", { name: "À vérifier" });
    expect(notices).toHaveTextContent("viennent des années précédentes : elles sont à confirmer");
    expect(within(notices).getByRole("link", { name: "Vérifier les plages horaires" })).toHaveAttribute("href", "/schedule/settings");
    await userEvent.click(screen.getByRole("button", { name: "Ajouter un cours" }));
    expect(await screen.findByRole("form", { name: "Nouveau cours" })).toHaveTextContent("Plages à confirmer : elles viennent des années précédentes.");
  });

  it("aucune plage connue : heures libres seulement", async () => {
    const { db } = await device();
    const profile = must(await db.repositories.profile.get());
    await db.repositories.profile.save({ ...profileDraftOf(profile), schoolKey: "calvin" });
    renderWith(Promise.resolve(db));
    await course(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Ajouter un cours" }));
    const form = await screen.findByRole("form", { name: "Nouveau cours" });
    expect(within(form).queryByRole("radio", { name: "Plages H1, H2…" })).toBeNull();
    expect(within(form).getByRole("textbox", { name: "Début" })).toBeInTheDocument();
  });
});

describe("compléments : vue jour, fiche, double envoi", () => {
  it("vue semaine après les cours : cours passés affichés ; vue jour : fiche d'un cours déplacé sans nouvelle salle", async () => {
    const { db, ids } = await device();
    await db.repositories.courses.create({ yearId: ids.year.id, subjectId: ids.english.id, weekday: 2, start: "08:15" as never, end: "09:00" as never, week: "AB", source: "manual" });
    await db.repositories.courseExceptions.create({ courseId: ids.frenchCourse.id, date: "2026-12-01" as never, kind: "moved", newStart: "13:30" as never, newEnd: "14:15" as never });
    const view = renderWith(Promise.resolve(db), () => new Date(2026, 11, 1, 14, 30));
    expect(await course(MATHS_MONDAY)).toBeInTheDocument();
    view.unmount();
    renderWith(Promise.resolve(db), () => new Date(2026, 11, 1, 14, 30), "/schedule?view=day");
    const list = (await course(/^Français, 13h30–14h15/)).closest("ol") as HTMLElement;
    // Après la pause et le dernier cours : ligne « maintenant » à la fin
    expect(within(list).getAllByRole("listitem").at(-1)).toHaveTextContent("Maintenant · 14h30");
    await userEvent.click(await course(/^Français, 13h30–14h15/));
    const sheet = await screen.findByRole("dialog", { name: "Français" });
    expect(within(sheet).getByRole("status")).toHaveTextContent("Ce jour-là, le cours est déplacé : 13h30–14h15.");
  });

  it("fiche : autres cours de la matière triés par jour puis par heure ; vue jour : retour au jour même par la bande", async () => {
    const { db, ids } = await device();
    for (const [weekday, start, end] of [[4, "13:00", "13:45"], [4, "08:15", "09:00"], [3, "09:05", "09:50"], [4, "10:10", "10:55"]] as const) {
      await db.repositories.courses.create({ yearId: ids.year.id, subjectId: ids.french.id, weekday, start: start as never, end: end as never, week: "AB", source: "manual" });
    }
    renderWith(Promise.resolve(db), () => MONDAY, "/schedule?view=day");
    await course(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Ma 1 (mardi 1 déc.)" }));
    expect(screen.getByRole("button", { name: "Revenir à aujourd'hui" })).toBeInTheDocument();
    await userEvent.click(await course(FRENCH_TUESDAY));
    const sheet = await screen.findByRole("dialog", { name: "Français" });
    expect(sheet).toHaveTextContent("Me 9h05, Je 8h15, Je 10h10, Je 13h00");
    await userEvent.click(within(sheet).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Lu 30 (lundi 30 nov.)" }));
    expect(screen.queryByRole("button", { name: "Revenir à aujourd'hui" })).toBeNull();
  });

  it("formulaire de cours : heure incomplète signalée ; enseignant·e saisi·e ; double envoi = un seul cours", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await course(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "Ajouter un cours" }));
    const form = await screen.findByRole("form", { name: "Nouveau cours" });
    await userEvent.selectOptions(within(form).getByRole("combobox", { name: "Matière" }), "🇬🇧 Anglais");
    await userEvent.click(within(form).getByRole("radio", { name: "vendredi" }));
    await userEvent.click(within(form).getByRole("radio", { name: "Heures libres" }));
    await userEvent.type(within(form).getByRole("textbox", { name: "Début" }), "14h");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("24 heures");
    await userEvent.type(within(form).getByRole("textbox", { name: "Fin" }), "15h");
    await userEvent.type(within(form).getByLabelText("Enseignant·e"), "M. Rossi");
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await screen.findByText("Cours de Anglais ajouté.")).toBeInTheDocument();
    const courses = await db.repositories.courses.listBySubject(ids.english.id);
    expect(courses).toHaveLength(1);
    expect((await db.repositories.teachers.list()).map((x) => x.displayName).sort()).toEqual(["M. Rossi", "Mme Keller"]);
  });

  it("feuille de déplacement : double envoi = une seule exception", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(FRENCH_TUESDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Déplacé ce jour-là…" }));
    const form = await screen.findByRole("form", { name: "Français : déplacé le 01.12.2026" });
    await userEvent.type(within(form).getByRole("textbox", { name: "Nouvelle salle" }), "B104");
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await screen.findByText("Cours de Français déplacé.")).toBeInTheDocument();
    expect(await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id)).toHaveLength(1);
  });
});
