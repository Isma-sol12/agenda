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
import { hold } from "../../../tests/fixtures/hold";
import { TEST_WIDTH } from "../../../tests/setup";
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
import { setWeekLetter } from "./actions";
import { SchedulePage } from "./SchedulePage";

/** Lundi 30 novembre 2026, 8h20 (heure de l'appareil). */
const MONDAY = new Date(2026, 10, 30, 8, 20);

afterEach(() => {
  vi.restoreAllMocks();
});

function renderWith(opening: Promise<OpenResult>, now: () => Date = () => MONDAY, path = "/schedule?view=week") {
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
const MATHS_MONDAY = /^Math(?:s|ématiques)\b.*, lundi 30 nov\.$/;
const FRENCH_TUESDAY = /^Français\b.*, mardi 1 déc\.$/;
/** Le seul jour visible des lecteurs d'écran dans la vue jour. */
const shownDay = () => screen.getByRole("region", { name: / (\d+) (nov|déc|juil)\.$/ });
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
    expect(maths).toHaveAccessibleName("Maths B204 A?, 8h00–8h45, Mme Keller, Annulé, A? semaine inconnue, lundi 30 nov.");
    expect(await course(FRENCH_TUESDAY)).toHaveAccessibleName("Français B?, 10h15–11h00, B? semaine inconnue, mardi 1 déc.");
    expect(screen.getAllByRole("region").flatMap((r) => r.getAttribute("aria-label") ?? [])).toEqual(["lundi 30 nov.", "mardi 1 déc.", "mercredi 2 déc.", "jeudi 3 déc.", "vendredi 4 déc."]);
    expect(screen.getByText("30 nov. au 4 déc.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" })).toBeInTheDocument();
    // L'état est écrit dans la case, pas seulement barré
    expect(maths).toHaveTextContent("annulé");
    expect(screen.queryByText("déplacé")).toBeNull();
    const notices = screen.getByRole("list", { name: "À vérifier" });
    expect(notices).toHaveTextContent("Agendo ne sait pas si cette semaine est une semaine A ou B");
    // Plages vérifiées (André-Chavanne) : aucun avertissement à leur sujet
    expect(notices).not.toHaveTextContent("plages horaires");
    expect(screen.getByRole("button", { name: "Semaine" })).toHaveAttribute("aria-pressed", "true");
  });

  it("flèches, vacances saisies", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await course(MATHS_MONDAY);
    for (let i = 0; i < 3; i++) await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(screen.getByText("21 au 25 déc.")).toBeInTheDocument();
    expect(screen.getAllByText("Vacances")).toHaveLength(6); // cinq colonnes, et le badge de la semaine
    expect(screen.getByRole("button", { name: "Vacances : choisir la semaine A ou B" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Semaine précédente" }));
    expect(screen.getByText("14 au 18 déc.")).toBeInTheDocument();
    for (let i = 0; i < 2; i++) await userEvent.click(screen.getByRole("button", { name: "Semaine précédente" }));
    expect(screen.getByText("30 nov. au 4 déc.")).toBeInTheDocument();
  });

  const swipeOn = (el: Element, fromX: number, toX: number, toY = 100) => {
    fireEvent.touchStart(el, { touches: [{ clientX: fromX, clientY: 100 }] });
    fireEvent.touchEnd(el, { changedTouches: [{ clientX: toX, clientY: toY }] });
  };

  it("balayage : semaine suivante ou précédente ; un geste vertical, trop court ou sans point ne change rien", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    const grid = () => screen.getAllByRole("region", { name: /^lundi/ })[0] as HTMLElement;
    await screen.findByRole("region", { name: "lundi 30 nov." });
    swipeOn(grid(), 300, 100);
    expect(screen.getByText("7 au 11 déc.")).toBeInTheDocument();
    swipeOn(grid(), 100, 300);
    expect(screen.getByText("30 nov. au 4 déc.")).toBeInTheDocument();
    swipeOn(grid(), 300, 260); // trop court
    swipeOn(grid(), 300, 200, 400); // vertical
    fireEvent.touchStart(grid(), { touches: [] });
    fireEvent.touchEnd(grid(), { changedTouches: [{ clientX: 0, clientY: 0 }] });
    fireEvent.touchEnd(grid(), { changedTouches: [] });
    expect(screen.getByText("30 nov. au 4 déc.")).toBeInTheDocument();
  });

  it("toucher un jour de la bande l'ouvre en vue jour", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await course(MATHS_MONDAY);
    const wednesday = screen.getByRole("button", { name: "mer. 2 (mercredi 2 déc.)" });
    expect(wednesday).not.toHaveAttribute("aria-pressed"); // en semaine, aucun jour n'est « choisi »
    await userEvent.click(wednesday);
    expect(screen.getByRole("heading", { name: "Mercredi 2 décembre" })).toBeInTheDocument();
    expect(screen.getByText("Pas de cours ce jour-là.", { ignore: "[aria-hidden] *" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "mer. 2 (mercredi 2 déc.)" })).toHaveAttribute("aria-pressed", "true");
  });

  it("hors de l'année scolaire : semaine sans cours, sans faux cadre « vide »", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db), () => new Date(2027, 6, 5, 9, 0));
    await screen.findByText("5 au 9 juil.");
    expect(screen.queryByRole("button", { name: /^Math(?:s|ématiques)/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Jour" }));
    expect(shownDay()).toHaveTextContent("Ce jour est en dehors de ton année scolaire.");
  });
});

describe("vue jour", () => {
  it("ouverture sur aujourd'hui ; la bande et le glissement changent de jour ; jour sans cours, vacances", async () => {
    const { db } = await device();
    const { container } = renderWith(Promise.resolve(db), () => MONDAY, "/schedule");
    expect(await screen.findByRole("heading", { name: "Lundi 30 novembre" })).toBeInTheDocument();
    const today = screen.getByRole("button", { name: "lun. 30 (lundi 30 nov.)" });
    expect(today).toHaveAttribute("aria-current", "date");
    expect(today).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Jour" })).toHaveAttribute("aria-pressed", "true");
    // Annulé : écrit, barré, et jamais présenté comme le cours du moment
    const maths = await course(MATHS_MONDAY);
    expect(maths).toHaveTextContent("8h00, Annulé");
    expect(maths).toHaveTextContent("B204");
    expect(maths.querySelector("s")).toHaveTextContent("Mathématiques");
    // Un seul jour à la fois pour les lecteurs d'écran et le clavier
    expect(container.querySelectorAll("section[inert]")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: FRENCH_TUESDAY })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "mar. 1 (mardi 1 déc.)" }));
    expect(screen.getByRole("heading", { name: "Mardi 1er décembre" })).toBeInTheDocument();
    expect(await course(FRENCH_TUESDAY)).toHaveTextContent("B? semaine inconnue");
    // Glisser vers mercredi : le jour change au milieu du geste
    const pager = shownDay().parentElement as HTMLElement;
    fireEvent.scroll(pager, { target: { scrollLeft: 1.4 * TEST_WIDTH } });
    expect(screen.getByRole("heading", { name: "Mardi 1er décembre" })).toBeInTheDocument();
    fireEvent.scroll(pager, { target: { scrollLeft: 1.6 * TEST_WIDTH } });
    expect(screen.getByRole("heading", { name: "Mercredi 2 décembre" })).toBeInTheDocument();
    expect(shownDay()).toHaveTextContent("Pas de cours ce jour-là.");

    await userEvent.click(screen.getByRole("button", { name: "Semaine" }));
    for (let i = 0; i < 3; i++) await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    await userEvent.click(screen.getByRole("button", { name: "Jour" }));
    expect(shownDay()).toHaveTextContent("Vacances : Vacances de Noël. Aucun cours.");
  });

  it("week-end sans cours : la vue jour montre le lundi de cette semaine", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db), () => new Date(2026, 11, 6, 10, 0), "/schedule");
    expect(await screen.findByRole("heading", { name: "Lundi 30 novembre" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { current: "date" })).toBeNull();
  });

  it("grande carte : cours en cours (« jusqu'à »), puis « Ensuite » et « Déjà passé » ; journée finie : la liste seule", async () => {
    const { db, ids } = await device();
    await db.repositories.settings.save({ ...must(await db.repositories.settings.get()), weekAReference: "2026-11-23" as never });
    for (const [start, end, room] of [["08:15", "09:50", "B204"], ["12:00", "12:45", "Aula"]] as const) {
      await db.repositories.courses.create({ yearId: ids.year.id, subjectId: ids.english.id, weekday: 2, start: start as never, end: end as never, week: "AB", source: "manual", room });
    }
    const at = (hour: number, minute: number) => renderWith(Promise.resolve(db), () => new Date(2026, 11, 1, hour, minute), "/schedule");
    let view = at(9, 0);
    const current = await screen.findByRole("button", { name: /^Anglais, 8h15–9h50 · B204, En cours, mardi 1 déc\.$/ });
    expect(current).toHaveTextContent("AnglaisSalle B204jusqu'à 9h50");
    expect(screen.getByRole("heading", { name: "Ensuite" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Déjà passé" })).toBeNull();
    // Semaine B connue : le cours de français (semaine B) n'est plus incertain
    expect(screen.getByRole("button", { name: /^Français, 10h15–11h00, mardi 1 déc\.$/ })).toBeInTheDocument();
    view.unmount();

    view = at(11, 30); // pause de midi : le prochain, avec son heure de début ; « Aula » sans « Salle »
    expect(await screen.findByRole("button", { name: /^Anglais, 12h00/ })).toHaveTextContent("AnglaisAula12h00");
    expect(screen.queryByRole("heading", { name: "Ensuite" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Déjà passé" })).toBeInTheDocument();
    view.unmount();

    at(16, 5);
    expect(await screen.findByRole("button", { name: /^Anglais, 12h00/ })).toHaveTextContent("Anglais12h00Aula");
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });
});

describe("grande carte : nom trop large", () => {
  it("le nom rapetisse au lieu d'être coupé au milieu d'un mot ; la place revenue, il reprend sa taille", async () => {
    const { db } = await device();
    const width = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(2 * TEST_WIDTH);
    let resized: () => void = () => undefined;
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { this.callback = callback; }
      callback: () => void;
      observe(el: Element) { if (el.tagName === "SPAN" && el.parentElement?.tagName === "B") resized = this.callback; }
      disconnect() { /* rien à arrêter */ }
    });
    renderWith(Promise.resolve(db), () => new Date(2026, 11, 1, 9, 0), "/schedule");
    const name = (await course(FRENCH_TUESDAY)).querySelector("b") as HTMLElement;
    expect(name.style.fontSize).toBe("19.6px"); // 40 px, deux fois trop large
    width.mockReturnValue(TEST_WIDTH);
    act(() => resized());
    expect(name.style.fontSize).toBe("");
    vi.unstubAllGlobals();
  });
});

describe("titre et écran mesurés", () => {
  it("date trop large (texte agrandi) : réduite pour rester sur une ligne", async () => {
    const { db } = await device();
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(2 * TEST_WIDTH);
    renderWith(Promise.resolve(db), () => MONDAY, "/schedule");
    expect((await screen.findByText("Lundi 30 novembre")).style.transform).toBe("scale(0.500)");
  });

  it("écran sans largeur (app en arrière-plan) : aucun jour n'est changé par erreur", async () => {
    const { db } = await device();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(0);
    renderWith(Promise.resolve(db), () => MONDAY, "/schedule");
    expect(await screen.findByRole("heading", { name: "Lundi 30 novembre" })).toBeInTheDocument();
  });
});

describe("passage de minuit", () => {
  it("l'horaire passe seul au jour suivant ; une date choisie par l'élève est gardée", async () => {
    const { db } = await device();
    let now = new Date(2026, 10, 30, 23, 59);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    renderWith(Promise.resolve(db), () => now, "/schedule");
    expect(await screen.findByRole("heading", { name: "Lundi 30 novembre" })).toBeInTheDocument();
    now = new Date(2026, 11, 1, 0, 0);
    act(() => {
      fireEvent.focus(window);
    });
    expect(await screen.findByRole("heading", { name: "Mardi 1er décembre" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "mar. 1 (mardi 1 déc.)" })).toHaveAttribute("aria-current", "date");
    // Choix de l'élève (jeudi), puis minuit suivant : jeudi reste affiché
    await userEvent.click(screen.getByRole("button", { name: "jeu. 3 (jeudi 3 déc.)" }));
    now = new Date(2026, 11, 2, 0, 0);
    act(() => {
      fireEvent.focus(window);
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "mer. 2 (mercredi 2 déc.)" })).toHaveAttribute("aria-current", "date"));
    expect(screen.getByRole("heading", { name: "Jeudi 3 décembre" })).toBeInTheDocument();
  });
});

describe("fiche d'un cours et exceptions d'un jour", () => {
  it("fiche : salle, enseignant, horaire, plages, semaine ; rétablir un cours annulé ce jour-là", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(MATHS_MONDAY));
    const sheet = await screen.findByRole("dialog", { name: "Mathématiques" });
    expect(within(sheet).getByText("Lundi")).toBeInTheDocument();
    expect(within(sheet).getByText("Semaine A")).toBeInTheDocument();
    // Date du jour écrite comme partout ailleurs (plus de « 30.11.2026 »)
    expect(within(sheet).getByRole("heading", { name: "Le lundi 30 nov." })).toBeInTheDocument();
    expect(within(sheet).getByText("B204")).toBeInTheDocument();
    expect(within(sheet).getByText("Mme Keller")).toBeInTheDocument();
    expect(within(sheet).getByText("8h00–8h45")).toBeInTheDocument();
    expect(within(sheet).queryByText("Aussi")).toBeNull(); // aucun autre cours de maths
    expect(sheet).toHaveTextContent("Agendo ne sait pas si cette semaine est A ou B");
    expect(within(sheet).getByRole("status")).toHaveTextContent("Ce jour-là, le cours est annulé.");
    await userEvent.click(within(sheet).getByRole("button", { name: "Rétablir le cours ce jour-là" }));
    expect(await within(sheet).findByText("Cours rétabli le 30.11.2026.")).toBeInTheDocument();
    expect(await db.repositories.courseExceptions.get(ids.cancelled.id)).toBeUndefined();
    await userEvent.click(within(sheet).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // La vue se rafraîchit après la fermeture : on attend l'étiquette à jour
    await waitFor(async () => expect(await course(MATHS_MONDAY)).not.toHaveAccessibleName(/Annulé/));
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
    await waitFor(async () => expect(await course(FRENCH_TUESDAY)).toHaveAccessibleName(/Annulé/));
    // Le jeudi : plage H1 reconnue
    await userEvent.click(await course(/^Français\b.*, jeudi 3 déc\.$/));
    expect(await screen.findByRole("dialog", { name: "Français" })).toHaveTextContent("Jeudi, H1");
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
    expect(screen.getByText("déplacé")).toBeInTheDocument();
    const [moved] = await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id);
    expect(moved).toMatchObject({ kind: "moved", date: "2026-12-01", newStart: "13:30", newEnd: "14:15", newRoom: "B104" });
  });

  it("déplacé vers un autre jour (un samedi) : visible aux deux jours ; rétabli depuis le nouveau jour ; autres semaines intactes", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(FRENCH_TUESDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Déplacé ce jour-là…" }));
    const form = await screen.findByRole("form", { name: "Français : déplacé le 01.12.2026" });
    expect(within(form).getByRole("radio", { name: "Le même jour" })).toBeChecked();
    expect(within(form).queryByRole("textbox", { name: "Nouvelle date" })).toBeNull();
    await userEvent.click(within(form).getByRole("radio", { name: "Un autre jour" }));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Date incomplète ou impossible");
    await userEvent.type(within(form).getByRole("textbox", { name: "Nouvelle date" }), "01.12.2026");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("C'est déjà le jour de ce cours");
    await userEvent.clear(within(form).getByRole("textbox", { name: "Nouvelle date" }));
    await userEvent.type(within(form).getByRole("textbox", { name: "Nouvelle date" }), "05.12.2026");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Cours de Français déplacé.")).toBeInTheDocument();
    const [moved] = await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id);
    expect(moved).toMatchObject({ kind: "moved", date: "2026-12-01", newDate: "2026-12-05" });
    expect(moved).not.toHaveProperty("newStart");
    // Le cours habituel n'a pas changé
    expect(await db.repositories.courses.get(ids.frenchCourse.id)).toEqual(ids.frenchCourse);
    // Mardi : toujours là, « Déplacé au samedi 5 déc. » ; samedi : la colonne apparaît, « Déplacé ici »
    expect(await course(/^Français\b.*, Déplacé au samedi 5 déc\., .*mardi 1 déc\.$/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "samedi 5 déc." })).toBeInTheDocument();
    await userEvent.click(await course(/^Français\b.*, Déplacé ici \(du mardi 1 déc\.\), .*samedi 5 déc\.$/));
    const sheet = await screen.findByRole("dialog", { name: "Français" });
    expect(within(sheet).getByRole("status")).toHaveTextContent("Cours déplacé ici, seulement cette fois (séance du mardi 1 déc.) : 10h15–11h00.");
    expect(within(sheet).queryByRole("button", { name: "Déplacé ce jour-là…" })).toBeNull();
    await userEvent.click(within(sheet).getByRole("button", { name: "Rétablir le cours le 01.12.2026" }));
    expect(await within(sheet).findByText("Cours rétabli le 01.12.2026.")).toBeInTheDocument();
    expect(await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id)).toEqual([]);
    await userEvent.click(within(sheet).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "samedi 5 déc." })).toBeNull());
    // Semaine suivante : rien n'a changé
    await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(await course(/^Français\b.*, mardi 8 déc\.$/)).not.toHaveAccessibleName(/Déplacé/);
  });

  it("rétabli depuis le jour d'origine ; fiche du jour d'origine : « déplacé au … »", async () => {
    const { db, ids } = await device();
    await db.repositories.courseExceptions.create({ courseId: ids.frenchCourse.id, date: "2026-12-01" as never, kind: "moved", newDate: "2026-12-03" as never, newRoom: "A1" });
    renderWith(Promise.resolve(db));
    expect(await course(/^Français A1\b.*, Déplacé ici \(du mardi 1 déc\.\), .*jeudi 3 déc\.$/)).toBeInTheDocument();
    await userEvent.click(await course(/^Français\b.*, Déplacé au jeudi 3 déc\., .*mardi 1 déc\.$/));
    const sheet = await screen.findByRole("dialog", { name: "Français" });
    expect(within(sheet).getByRole("status")).toHaveTextContent("Ce jour-là, le cours est déplacé au jeudi 3 déc. : 10h15–11h00 · A1.");
    await userEvent.click(within(sheet).getByRole("button", { name: "Rétablir le cours le 01.12.2026" }));
    expect(await within(sheet).findByText("Cours rétabli le 01.12.2026.")).toBeInTheDocument();
    expect(await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id)).toEqual([]);
  });

  it("vers un jour de vacances : avertissement, confirmation obligatoire ; autre cours au même moment : signalé sans bloquer", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(FRENCH_TUESDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Déplacé ce jour-là…" }));
    const form = await screen.findByRole("form");
    await userEvent.click(within(form).getByRole("radio", { name: "Un autre jour" }));
    const dateField = within(form).getByRole("textbox", { name: "Nouvelle date" });
    // Lundi 7 décembre à 8h00 : même moment que les mathématiques
    await userEvent.type(dateField, "07.12.2026");
    await userEvent.type(within(form).getByRole("textbox", { name: "Nouveau début" }), "8h00");
    await userEvent.type(within(form).getByRole("textbox", { name: "Nouvelle fin" }), "8h45");
    expect(form).toHaveTextContent("Attention : au même moment que Mathématiques (8h00–8h45). Tu peux enregistrer quand même.");
    // Hors de l'année scolaire : refusé
    await userEvent.clear(dateField);
    await userEvent.type(dateField, "01.07.2027");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Cette date est en dehors de ton année scolaire (du 24.08.2026 au 25.06.2027).");
    // Pendant les vacances de Noël
    await userEvent.clear(dateField);
    await userEvent.type(dateField, "22.12.2026");
    expect(form).toHaveTextContent("Le 22.12.2026, ce sont les vacances (Vacances de Noël).");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Coche la case pour confirmer le cours pendant les vacances.");
    expect(await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id)).toEqual([]);
    await userEvent.click(within(form).getByRole("checkbox", { name: "Je confirme : ce cours a lieu pendant les vacances" }));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Cours de Français déplacé.")).toBeInTheDocument();
    const [moved] = await db.repositories.courseExceptions.listByCourse(ids.frenchCourse.id);
    expect(moved).toMatchObject({ date: "2026-12-01", newDate: "2026-12-22", newStart: "08:00", newEnd: "08:45" });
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
    renderWith(Promise.resolve(db), () => MONDAY, "/schedule");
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
    await userEvent.click(await course(/^Math(?:s|ématiques) D305 A\?, 8h00–8h45/));
    await userEvent.click(await screen.findByRole("button", { name: "Modifier le cours" }));
    await userEvent.click(within(await screen.findByRole("form")).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("changer le jour d'un cours qui a des exceptions : présentées d'abord, rien sans confirmation, puis « Annuler » rend tout", async () => {
    const { db, ids } = await device();
    await db.repositories.courseExceptions.create({ courseId: ids.mathsCourse.id, date: "2026-12-07" as never, kind: "moved", newDate: "2026-12-09" as never, newStart: "13:30" as never, newEnd: "14:15" as never, newRoom: "B104" });
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(MATHS_MONDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Modifier le cours" }));
    let form = await screen.findByRole("form", { name: "Modifier le cours" });
    await userEvent.click(within(form).getByRole("radio", { name: "jeudi" }));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    // Présentées une par une, avant toute modification
    let dialog = await screen.findByRole("alertdialog", { name: "Changer le jour du cours de Mathématiques ?" });
    expect(dialog).toHaveAccessibleDescription(/l'ancien jour \(lundi\).*nouveau jour \(jeudi\).*tu pourras annuler/);
    expect(within(dialog).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Annulé le 30.11.2026", "Déplacé le 07.12.2026 : au mercredi 9 déc. · 13h30–14h15 · B104"]);
    expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus();
    // « Annuler » : retour au formulaire, rien n'est écrit
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    form = await screen.findByRole("form", { name: "Modifier le cours" });
    expect(within(form).getByRole("radio", { name: "jeudi" })).toBeChecked();
    expect((await db.repositories.courses.get(ids.mathsCourse.id))?.weekday).toBe(1);
    expect(await db.repositories.courseExceptions.listByCourse(ids.mathsCourse.id)).toHaveLength(2);
    // Confirmation explicite
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Changer le jour" }));
    expect(await screen.findByText("Cours de Mathématiques modifié. Retirés de l'ancien jour : 2.")).toBeInTheDocument();
    expect((await db.repositories.courses.get(ids.mathsCourse.id))?.weekday).toBe(4);
    expect(await db.repositories.courseExceptions.listByCourse(ids.mathsCourse.id)).toEqual([]);
    // « Annuler » : le cours revient au lundi, avec ses deux exceptions
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect((await db.repositories.courses.get(ids.mathsCourse.id))?.weekday).toBe(1));
    expect((await db.repositories.courseExceptions.listByCourse(ids.mathsCourse.id)).map((e) => e.date).sort()).toEqual(["2026-11-30", "2026-12-07"]);
    await waitFor(async () => expect(await course(MATHS_MONDAY)).toHaveAccessibleName(/Annulé/));
  });

  it("changement de jour : sans exception, enregistré directement ; refusé ou « Annuler » impossible : message clair", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    // Français (mardi) n'a aucune exception : pas de confirmation
    await userEvent.click(await course(FRENCH_TUESDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Modifier le cours" }));
    let form = await screen.findByRole("form", { name: "Modifier le cours" });
    await userEvent.click(within(form).getByRole("radio", { name: "mercredi" }));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Cours de Français modifié.")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // Maths : écriture refusée → message dans le formulaire, rien n'a changé
    await userEvent.click(await course(MATHS_MONDAY));
    await userEvent.click(await screen.findByRole("button", { name: "Modifier le cours" }));
    form = await screen.findByRole("form", { name: "Modifier le cours" });
    await userEvent.click(within(form).getByRole("radio", { name: "mardi" }));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    const spy = vi.spyOn(db.ctx.db.table("courses"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Changer le jour" }));
    expect(await within(await screen.findByRole("form", { name: "Modifier le cours" })).findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");
    spy.mockRestore();
    expect(await db.repositories.courseExceptions.listByCourse(ids.mathsCourse.id)).toHaveLength(1);
    // Puis réussi ; « Annuler » refusé : message
    await userEvent.click(within(screen.getByRole("form", { name: "Modifier le cours" })).getByRole("button", { name: "Enregistrer" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Changer le jour" }));
    expect(await screen.findByText("Cours de Mathématiques modifié. Retirés de l'ancien jour : 1.")).toBeInTheDocument();
    vi.spyOn(db.ctx.db.table("courses"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect((await db.repositories.courses.get(ids.mathsCourse.id))?.weekday).toBe(2);
  });

  it("suppression en maintenant le bouton, puis « Annuler » : le cours et son annulation reviennent", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(await course(MATHS_MONDAY));
    const remove = await screen.findByRole("button", { name: "Maintenir pour supprimer" });
    expect(screen.getByRole("dialog")).toHaveTextContent("Il disparaît de toutes les semaines. Ses devoirs sont gardés");
    await userEvent.click(remove); // un toucher court ne supprime rien
    expect(await db.repositories.courses.get(ids.mathsCourse.id)).toBeDefined();
    await hold(remove);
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
    await hold(await screen.findByRole("button", { name: "Maintenir pour supprimer" }));
    expect(await screen.findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect(remove).toHaveBeenCalledOnce();
    // Nouvelle tentative réussie, mais « Annuler » échoue
    vi.spyOn(db.repositories.courses, "restore").mockRejectedValueOnce(new RepositoryError("conflict", "x"));
    await userEvent.click(await course(MATHS_MONDAY));
    await hold(await screen.findByRole("button", { name: "Maintenir pour supprimer" }));
    await screen.findByText("Cours de Mathématiques supprimé.");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/modifié entre-temps/)).toBeInTheDocument();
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
    expect(await course(MATHS_MONDAY)).toHaveAccessibleName("Maths B204, 8h00–8h45, Mme Keller, Annulé, lundi 30 nov.");
    // Semaine suivante : semaine B
    await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(screen.getByRole("button", { name: "Semaine B : choisir la semaine A ou B" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Semaine B : choisir la semaine A ou B" }));
    const again = await screen.findByRole("dialog", { name: "Semaine A ou B ?" });
    expect(again).toHaveTextContent("Cette semaine : semaine B.");
    await userEvent.click(within(again).getByRole("button", { name: "Je ne sais pas" }));
    expect(await screen.findByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" })).toBeInTheDocument();
  });

  it("reprise après Noël : rappel sur la semaine de reprise ; « Non, semaine A » corrige à partir du 4 janvier seulement ; « Annuler » ; « Oui »", async () => {
    const { db } = await device();
    await setWeekLetter(db, "2026-11-30" as never, "A");
    renderWith(Promise.resolve(db));
    await course(MATHS_MONDAY);
    expect(screen.queryByText(/Après « Vacances de Noël »/)).toBeNull(); // trop tôt (rappel dès le 14 décembre)
    for (let i = 0; i < 5; i++) await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(screen.getByText("4 au 8 janv.")).toBeInTheDocument();
    const notices = screen.getByRole("list", { name: "À vérifier" });
    expect(notices).toHaveTextContent("Après « Vacances de Noël », la semaine du 4 janv. sera une semaine B (selon l'alternance). Est-ce bien le cas ?");
    expect(screen.getByRole("button", { name: "Semaine B : choisir la semaine A ou B" })).toBeInTheDocument();
    await userEvent.click(within(notices).getByRole("button", { name: "Non, semaine A" }));
    expect(await screen.findByText("Semaine du 4 janv. : semaine A.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Semaine A : choisir la semaine A ou B" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "À vérifier" })).toBeNull();
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "A" }]);
    // Les semaines d'avant n'ont pas changé : 14 décembre toujours A, semaine des vacances « Vacances »
    await userEvent.click(screen.getByRole("button", { name: "Semaine précédente" }));
    expect(screen.getByRole("button", { name: "Vacances : choisir la semaine A ou B" })).toBeInTheDocument();
    for (let i = 0; i < 2; i++) await userEvent.click(screen.getByRole("button", { name: "Semaine précédente" }));
    expect(screen.getByRole("button", { name: "Semaine A : choisir la semaine A ou B" })).toBeInTheDocument();
    // « Annuler » : la correction disparaît, exactement
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect((await db.repositories.settings.get())?.weekLetterCorrections).toBeUndefined());
    expect((await db.repositories.settings.get())?.weekAReference).toBe("2026-11-30");
    for (let i = 0; i < 3; i++) await userEvent.click(screen.getByRole("button", { name: "Semaine suivante" }));
    await userEvent.click(await screen.findByRole("button", { name: "Oui, semaine B" }));
    expect(await screen.findByText("Semaine du 4 janv. : semaine B.")).toBeInTheDocument();
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "B" }]);
    await waitFor(() => expect(screen.queryByRole("list", { name: "À vérifier" })).toBeNull());
  });

  it("reprise : enregistrement ou « Annuler » refusés : message clair", async () => {
    const { db } = await device();
    await setWeekLetter(db, "2026-11-30" as never, "A");
    renderWith(Promise.resolve(db), () => new Date(2026, 11, 16, 9, 0)); // mercredi 16 décembre : rappel déjà affiché
    const save = vi.spyOn(db.repositories.settings, "save").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await userEvent.click(await screen.findByRole("button", { name: "Oui, semaine B" }));
    expect(await screen.findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toBeUndefined();
    save.mockRestore();
    await userEvent.click(screen.getByRole("button", { name: "Oui, semaine B" }));
    expect(await screen.findByText("Semaine du 4 janv. : semaine B.")).toBeInTheDocument();
    vi.spyOn(db.repositories.settings, "save").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "B" }]);
  });

  it("feuille : « À partir de cette semaine » choisi par défaut ; « Pour toute l'année » ; « Je ne sais pas » ; chaque fois « Annuler »", async () => {
    const { db } = await device();
    await setWeekLetter(db, "2026-11-30" as never, "A");
    await setWeekLetter(db, "2027-01-04" as never, "A");
    renderWith(Promise.resolve(db));
    await userEvent.click(await screen.findByRole("button", { name: "Semaine A : choisir la semaine A ou B" }));
    let sheet = await screen.findByRole("dialog", { name: "Semaine A ou B ?" });
    expect(within(sheet).getByRole("radio", { name: /^À partir de cette semaine/ })).toBeChecked();
    expect(within(sheet).getByRole("radio", { name: /^Pour toute l'année/ })).not.toBeChecked();
    // Par défaut : correction à partir du 30 novembre, les semaines d'avant ne changent pas
    await userEvent.click(within(sheet).getByRole("button", { name: "Une semaine B" }));
    expect(await screen.findByText("Semaine A/B enregistrée.")).toBeInTheDocument();
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2026-11-30", letter: "B" }, { from: "2027-01-04", letter: "A" }]);
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "A" }]));
    // Pour toute l'année : la référence change, les corrections sont retirées
    await userEvent.click(await screen.findByRole("button", { name: "Semaine A : choisir la semaine A ou B" }));
    sheet = await screen.findByRole("dialog", { name: "Semaine A ou B ?" });
    await userEvent.click(within(sheet).getByRole("radio", { name: /^Pour toute l'année/ }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Une semaine B" }));
    expect(await screen.findByRole("button", { name: "Semaine B : choisir la semaine A ou B" })).toBeInTheDocument();
    let settings = await db.repositories.settings.get();
    expect([settings?.weekAReference, settings?.weekLetterCorrections]).toEqual(["2026-11-23", undefined]);
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect((await db.repositories.settings.get())?.weekAReference).toBe("2026-11-30"));
    settings = await db.repositories.settings.get();
    expect(settings?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "A" }]);
    // « Je ne sais pas » : tout est effacé ; « Annuler » rend tout
    await userEvent.click(await screen.findByRole("button", { name: "Semaine A : choisir la semaine A ou B" }));
    sheet = await screen.findByRole("dialog", { name: "Semaine A ou B ?" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Je ne sais pas" }));
    expect(await screen.findByText("Semaine A/B effacée : les cours A et B sont signalés.")).toBeInTheDocument();
    settings = await db.repositories.settings.get();
    expect([settings?.weekAReference, settings?.weekLetterCorrections]).toEqual([undefined, undefined]);
    vi.spyOn(db.repositories.settings, "save").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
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
    renderWith(Promise.resolve(db), () => new Date(2026, 11, 1, 14, 30), "/schedule");
    await userEvent.click(await course(/^Français, 13h30–14h15/));
    const sheet = await screen.findByRole("dialog", { name: "Français" });
    expect(within(sheet).getByRole("status")).toHaveTextContent("Ce jour-là, le cours est déplacé : 13h30–14h15.");
  });

  it("fiche : autres cours de la matière triés par jour puis par heure ; vue jour : retour au jour même par la bande", async () => {
    const { db, ids } = await device();
    for (const [weekday, start, end] of [[4, "13:00", "13:45"], [4, "08:15", "09:00"], [3, "09:05", "09:50"], [4, "10:10", "10:55"]] as const) {
      await db.repositories.courses.create({ yearId: ids.year.id, subjectId: ids.french.id, weekday, start: start as never, end: end as never, week: "AB", source: "manual" });
    }
    renderWith(Promise.resolve(db), () => MONDAY, "/schedule");
    await course(MATHS_MONDAY);
    await userEvent.click(screen.getByRole("button", { name: "mar. 1 (mardi 1 déc.)" }));
    await userEvent.click(await course(FRENCH_TUESDAY));
    const sheet = await screen.findByRole("dialog", { name: "Français" });
    expect(sheet).toHaveTextContent("Me 9h05, Je 8h15, Je 10h10, Je 13h00");
    await userEvent.click(within(sheet).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "lun. 30 (lundi 30 nov.)" }));
    expect(await course(MATHS_MONDAY)).toBeInTheDocument();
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
