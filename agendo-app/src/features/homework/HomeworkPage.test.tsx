/* =========================================================
   Onglet Devoirs — liste (étape 3.4.2), avec la vraie base
   (fake-indexeddb) et une année réaliste : états, cinq groupes,
   filtres (statut, matière, adresse), « Fait » et « Annuler »,
   stockage plein, passage de minuit, écriture venue d'un autre onglet.
   ========================================================= */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { must } from "../../../tests/fixtures/domain";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import type { OpenResult } from "../../db/open";
import type { LocalDate } from "../../domain/schemas/common";
import { ToastProvider } from "../../ui/components/Toast";
import { addHomework, setHomeworkDone } from "./actions";
import { HomeworkPage } from "./HomeworkPage";

/** Jeudi 3 décembre 2026, 10h00 (heure de l'appareil). */
const THURSDAY = new Date(2026, 11, 3, 10, 0);
const d = (s: string) => s as LocalDate;

afterEach(() => {
  vi.restoreAllMocks();
});

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}

/** Change l'adresse sans passer par les filtres (comme le retour arrière ou un lien depuis une fiche de cours). */
function GoTo({ to }: { to: string }) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(to)}>
      aller
    </button>
  );
}

function renderWith(opening: Promise<OpenResult>, now: () => Date = () => THURSDAY, path = "/homework") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DatabaseProvider opening={opening}>
        <ClockProvider now={now}>
          <ToastProvider>
            <HomeworkPage />
            <Location />
            <GoTo to="/homework?status=overdue" />
          </ToastProvider>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

/**
 * Année réaliste + un devoir dans chaque groupe (jeudi 3 décembre) :
 * en retard (mardi 1er, maths), aujourd'hui (français), demain (anglais,
 * matière ensuite archivée), cette semaine (dimanche 6, maths, priorité
 * haute) ; plus tard : les devoirs de l'année (maths 07.12, français 08.12
 * priorité basse) ; un devoir déjà fait.
 */
async function device() {
  const env = testEnv();
  const db = await openReady(env);
  const ids = await fillSchoolYear(db);
  const add = (subjectId: string, text: string, dueDate: string, priority: 1 | 2 | 3 = 2) => addHomework(db, { subjectId: subjectId as never, text, dueDate: d(dueDate), priority });
  const overdue = await add(ids.maths.id, "Exercices p. 52", "2026-12-01");
  const today = await add(ids.french.id, "Fiche de lecture ch. 3", "2026-12-03");
  const tomorrow = await add(ids.english.id, "Essay « My hero »", "2026-12-04");
  const week = await add(ids.maths.id, "Série 3, ex. 1 à 8", "2026-12-06", 3);
  const done = (await setHomeworkDone(db, await add(ids.french.id, "Résumé déjà rendu", "2026-12-02"), true)).saved;
  await db.repositories.subjects.archive(ids.english.id);
  return { env, db, ids, hw: { overdue, today, tomorrow, week, done } };
}

const quota = () => new DOMException("plein", "QuotaExceededError");
const location = () => screen.getByTestId("location").textContent;
const headings = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
const rowOf = (text: string) => must(screen.getByText(text).closest("li"));

describe("états", () => {
  it("ouverture de la base : titre toujours présent", async () => {
    renderWith(new Promise(() => undefined));
    expect(screen.getByRole("heading", { level: 1, name: "Devoirs" })).toBeInTheDocument();
    expect(screen.getByText("Ouverture des données…")).toBeInTheDocument();
  });
  it("mode secours : avis de secours, aucune liste", async () => {
    renderWith(Promise.resolve<OpenResult>({ status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() }));
    expect(await screen.findByRole("heading", { level: 1, name: "Devoirs" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });
  it("lecture impossible : message et « Réessayer »", async () => {
    const db = await openReady(testEnv());
    const read = vi.spyOn(db, "readDataset").mockRejectedValueOnce(new Error("lecture"));
    renderWith(Promise.resolve(db));
    expect(await screen.findByRole("alert")).toHaveTextContent("Les devoirs n'ont pas pu être lus.");
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Aucune matière" })).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("aucune matière : lien vers l'onglet Matières", async () => {
    renderWith(Promise.resolve(await openReady(testEnv())));
    expect(await screen.findByRole("heading", { level: 2, name: "Aucune matière" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajouter des matières" })).toHaveAttribute("href", "/subjects");
  });
  it("des matières, aucun devoir : « Aucun devoir », pas de filtres", async () => {
    const db = await openReady(testEnv());
    const ids = await fillSchoolYear(db);
    for (const h of [ids.linkedHomework, ids.frenchHomework]) await db.repositories.homework.remove(h.id);
    renderWith(Promise.resolve(db));
    expect(await screen.findByRole("heading", { level: 2, name: "Aucun devoir" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Afficher" })).toBeNull();
  });
});

describe("groupes, contenu des lignes", () => {
  it("En retard, Aujourd'hui, Demain · vendredi, Cette semaine, Plus tard ; faits et supprimés absents", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await screen.findByText("Exercices p. 52");
    expect(headings()).toEqual(["En retard", "Aujourd'hui", "Demain · vendredi", "Cette semaine", "Plus tard"]);
    expect(screen.queryByText("Résumé déjà rendu")).toBeNull();
    expect(screen.queryByText("Vocabulaire unité 2")).toBeNull(); // à la corbeille
    const later = must(screen.getByRole("heading", { level: 2, name: "Plus tard" }).closest("section"));
    // Priorité normale (07.12) avant basse (08.12)
    expect(within(later).getAllByRole("listitem").map((li) => li.querySelector("b")?.textContent)).toEqual(["Exercices 4 à 7 p. 52", "Lire le chapitre 3"]);
  });
  it("une ligne : case « Fait », description, matière (archivée signalée), priorité et date écrites", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    const week = rowOf(await textOf("Série 3, ex. 1 à 8"));
    expect(within(week).getByRole("checkbox", { name: "Fait : Série 3, ex. 1 à 8" })).not.toBeChecked();
    expect(week).toHaveTextContent("📐 Mathématiques");
    expect(week).toHaveTextContent("Priorité haute");
    expect(week).toHaveTextContent("À rendre le");
    expect(week).toHaveTextContent("Di6 déc.");
    expect(rowOf("Essay « My hero »")).toHaveTextContent("Anglais (archivée)");
    expect(rowOf("Lire le chapitre 3")).toHaveTextContent("Priorité basse");
    expect(rowOf("Exercices p. 52").className).toMatch(/late/);
    expect(rowOf("Fiche de lecture ch. 3").className).not.toMatch(/late/);
  });
});

describe("« Fait » et « Annuler »", () => {
  it("cocher : le devoir passe dans « Faits » ; « Annuler » le remet exactement à faire", async () => {
    const { db, hw } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(within(rowOf(await textOf("Fiche de lecture ch. 3"))).getByRole("checkbox"));
    expect(await screen.findByText("« Fiche de lecture ch. 3 » : fait.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Fiche de lecture ch. 3")).toBeNull());
    expect((await db.repositories.homework.get(hw.today.id))?.doneAt).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText("Fiche de lecture ch. 3")).toBeInTheDocument();
    expect(await db.repositories.homework.get(hw.today.id)).not.toHaveProperty("doneAt");
  });
  it("« Faits » : décocher remet à faire ; « Annuler » rend la même date qu'avant", async () => {
    const { db, hw } = await device();
    renderWith(Promise.resolve(db), () => THURSDAY, "/homework?status=done");
    const box = within(rowOf(await textOf("Résumé déjà rendu"))).getByRole("checkbox");
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(await screen.findByText("« Résumé déjà rendu » : remis à faire.")).toBeInTheDocument();
    await waitFor(async () => expect(await db.repositories.homework.get(hw.done.id)).not.toHaveProperty("doneAt"));
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect((await db.repositories.homework.get(hw.done.id))?.doneAt).toBe(hw.done.doneAt));
  });
  it("stockage plein : message clair, rien n'a changé, la case reste à faire", async () => {
    const { db, hw } = await device();
    renderWith(Promise.resolve(db));
    const box = within(rowOf(await textOf("Exercices p. 52"))).getByRole("checkbox");
    vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    await userEvent.click(box);
    expect(await screen.findByText(/L'espace de stockage est plein/)).toBeInTheDocument();
    expect(await db.repositories.homework.get(hw.overdue.id)).toEqual(hw.overdue);
    expect(within(rowOf("Exercices p. 52")).getByRole("checkbox")).not.toBeChecked();
  });
  it("devoir modifié dans un autre onglet : « Annuler » refusé avec un message, rien n'est écrasé", async () => {
    const { db, hw } = await device();
    renderWith(Promise.resolve(db));
    await userEvent.click(within(rowOf(await textOf("Exercices p. 52"))).getByRole("checkbox"));
    await screen.findByText("« Exercices p. 52 » : fait.");
    const current = must(await db.repositories.homework.get(hw.overdue.id));
    await db.repositories.homework.update(current.id, { text: "Changé ailleurs" }, { expectedRev: current.rev });
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/modifié entre-temps/)).toBeInTheDocument();
    expect((await db.repositories.homework.get(hw.overdue.id))?.doneAt).toBeDefined();
  });
});

describe("filtres", () => {
  it("statut : En retard (avec son nombre), Faits, Tous ; gardé dans l'adresse", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    const group = await screen.findByRole("group", { name: "Afficher" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["À faire", "En retard · 1", "Faits", "Tous"]);
    expect(within(group).getByRole("button", { name: "À faire" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(within(group).getByRole("button", { name: "En retard · 1" }));
    expect(headings()).toEqual(["En retard"]);
    expect(location()).toBe("/homework?status=overdue");
    await userEvent.click(within(group).getByRole("button", { name: "Faits" }));
    expect(headings()).toEqual(["Faits"]);
    await userEvent.click(within(group).getByRole("button", { name: "Tous" }));
    expect(headings()).toEqual(["En retard", "Aujourd'hui", "Demain · vendredi", "Cette semaine", "Plus tard", "Faits"]);
    await userEvent.click(within(group).getByRole("button", { name: "À faire" }));
    expect(location()).toBe("/homework");
  });
  it("matière : liste des matières (archivée avec des devoirs à la fin), combinée au statut ; « Toutes les matières »", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    const select = await screen.findByRole("combobox", { name: "Matière" });
    const names = within(select).getAllByRole("option").map((o) => o.textContent);
    expect(names[0]).toBe("Toutes les matières");
    expect(names.at(-1)).toBe("Anglais (archivée)");
    await userEvent.selectOptions(select, ids.maths.id);
    expect(location()).toBe(`/homework?subject=${ids.maths.id}`);
    expect(headings()).toEqual(["En retard", "Cette semaine", "Plus tard"]);
    expect(screen.queryByText("Fiche de lecture ch. 3")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Faits" }));
    expect(screen.getByRole("heading", { level: 2, name: "Aucun devoir fait" })).toBeInTheDocument();
    expect(screen.getByText("Rien ne correspond à ce filtre dans cette matière.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Voir tous les devoirs à faire" }));
    expect(location()).toBe("/homework");
    expect(screen.getByRole("combobox", { name: "Matière" })).toHaveValue("");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Matière" }), ids.maths.id);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Matière" }), "");
    expect(location()).toBe("/homework");
  });
  it("adresse : filtre repris à l'ouverture ; valeurs inconnues ignorées", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db), () => THURSDAY, `/homework?status=overdue&subject=${ids.french.id}`);
    expect(await screen.findByRole("heading", { level: 2, name: "Aucun devoir en retard" })).toBeInTheDocument();
    expect(screen.getByText("Rien ne correspond à ce filtre dans cette matière.")).toBeInTheDocument();
  });
  it("matière inconnue dans l'adresse : toutes les matières ; filtre par défaut sans résultat : pas de bouton de retour", async () => {
    const { db, hw } = await device();
    renderWith(Promise.resolve(db), () => THURSDAY, "/homework?status=nimporte&subject=00000000-0000-4000-8000-00000000dead");
    expect(await screen.findByText("Exercices p. 52")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Matière" })).toHaveValue("");
    // Tout fait : « Aucun devoir à faire », sans bouton (c'est déjà le filtre par défaut)
    for (const h of Object.values(hw)) if (h.doneAt === undefined) await setHomeworkDone(db, must(await db.repositories.homework.get(h.id)), true);
    for (const h of await db.repositories.homework.list()) if (h.doneAt === undefined) await setHomeworkDone(db, h, true);
    expect(await screen.findByRole("heading", { level: 2, name: "Aucun devoir à faire" })).toBeInTheDocument();
    expect(screen.getByText("Rien ne correspond à ce filtre.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Voir tous les devoirs à faire" })).toBeNull();
  });
  it("deux choix rapides, avant que l'adresse soit appliquée : les deux sont gardés (statut puis matière, matière puis statut)", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db), () => THURSDAY, "/homework?status=done");
    const group = await screen.findByRole("group", { name: "Afficher" });
    // Même act : aucun rendu entre les deux choix (élève rapide, téléphone lent)
    act(() => {
      fireEvent.click(within(group).getByRole("button", { name: "Tous" }));
      fireEvent.change(screen.getByRole("combobox", { name: "Matière" }), { target: { value: ids.maths.id } });
    });
    await waitFor(() => expect(location()).toBe(`/homework?status=all&subject=${ids.maths.id}`));
    expect(within(group).getByRole("button", { name: "Tous" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox", { name: "Matière" })).toHaveValue(ids.maths.id);
    act(() => {
      fireEvent.change(screen.getByRole("combobox", { name: "Matière" }), { target: { value: ids.english.id } });
      fireEvent.click(within(group).getByRole("button", { name: "Faits" }));
    });
    await waitFor(() => expect(location()).toBe(`/homework?status=done&subject=${ids.english.id}`));
    expect(within(group).getByRole("button", { name: "Faits" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox", { name: "Matière" })).toHaveValue(ids.english.id);
    // « Voir tous les devoirs à faire » remplace tout, même juste après un autre choix
    expect(screen.getByRole("heading", { level: 2, name: "Aucun devoir fait" })).toBeInTheDocument();
    act(() => {
      fireEvent.click(within(group).getByRole("button", { name: "Tous" }));
      fireEvent.click(screen.getByRole("button", { name: "Voir tous les devoirs à faire" }));
    });
    await waitFor(() => expect(location()).toBe("/homework"));
  });
  it("adresse changée autrement (retour, lien) : le choix suivant part de la nouvelle adresse", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    const group = await screen.findByRole("group", { name: "Afficher" });
    await userEvent.click(within(group).getByRole("button", { name: "Faits" }));
    expect(location()).toBe("/homework?status=done");
    await userEvent.click(screen.getByRole("button", { name: "aller" }));
    expect(location()).toBe("/homework?status=overdue");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Matière" }), ids.maths.id);
    expect(location()).toBe(`/homework?status=overdue&subject=${ids.maths.id}`);
  });
  it("« Tous » sans aucun devoir de la matière : « Aucun devoir »", async () => {
    const { db, ids } = await device();
    const empty = await db.repositories.subjects.create({ customName: "Option vide", color: ids.maths.color, icon: ids.maths.icon, countsInGeneralAverage: false });
    renderWith(Promise.resolve(db), () => THURSDAY, `/homework?status=all&subject=${empty.id}`);
    expect(await screen.findByRole("heading", { level: 2, name: "Aucun devoir" })).toBeInTheDocument();
  });
});

describe("mises à jour automatiques", () => {
  it("passage de minuit : les devoirs changent de groupe sans recharger", async () => {
    const { db } = await device();
    let now = new Date(2026, 11, 3, 23, 59);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    renderWith(Promise.resolve(db), () => now);
    await screen.findByText("Exercices p. 52");
    expect(headings()).toContain("Demain · vendredi");
    now = new Date(2026, 11, 4, 0, 0);
    act(() => {
      fireEvent.focus(window);
    });
    await waitFor(() => expect(headings()).toEqual(["En retard", "Aujourd'hui", "Cette semaine", "Plus tard"]));
    const late = must(screen.getByRole("heading", { level: 2, name: "En retard" }).closest("section"));
    expect(within(late).getByText("Fiche de lecture ch. 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Aujourd'hui" }).closest("section")).toHaveTextContent("Essay « My hero »");
  });
  it("écriture venue d'un autre onglet (ou d'un autre écran) : la liste se met à jour seule", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await screen.findByText("Exercices p. 52");
    await act(async () => {
      await addHomework(db, { subjectId: ids.french.id, text: "Ajouté ailleurs", dueDate: d("2026-12-03"), priority: 3 });
    });
    const today = must((await screen.findByText("Ajouté ailleurs")).closest("section"));
    // Priorité haute d'abord
    expect(within(today).getAllByRole("listitem")[0]).toHaveTextContent("Ajouté ailleurs");
  });
});

async function textOf(text: string): Promise<string> {
  await screen.findByText(text);
  return text;
}
