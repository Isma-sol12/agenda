/* =========================================================
   Réglages de l'horaire (étape 3.3) avec la vraie base : semaine A/B,
   plages horaires (vérifiées, à confirmer, aucune ; générateur, saisie,
   retour au profil), vacances saisies (ajout, suppression, « Annuler »),
   erreurs sans rien écrire.
   ========================================================= */
import { afterEach, describe, expect, it, vi } from "vitest";
import { must } from "../../../tests/fixtures/domain";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import { RepositoryError } from "../../db/errors";
import type { OpenResult } from "../../db/open";
import { ToastProvider } from "../../ui/components/Toast";
import { profileDraftOf } from "../setup/save";
import { setWeekLetter } from "./actions";
import { checkHoliday } from "./HolidayForm";
import { ScheduleSettingsPage } from "./ScheduleSettingsPage";

const NOW = new Date(2026, 11, 3, 10, 0);

afterEach(() => {
  vi.restoreAllMocks();
});

function renderWith(opening: Promise<OpenResult>) {
  return render(
    <MemoryRouter initialEntries={["/schedule/settings"]}>
      <DatabaseProvider opening={opening}>
        <ClockProvider now={() => NOW}>
          <ToastProvider>
            <ScheduleSettingsPage />
          </ToastProvider>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

async function device(schoolKey?: string) {
  const db = await openReady(testEnv());
  const ids = await fillSchoolYear(db);
  if (schoolKey !== undefined) {
    const profile = must(await db.repositories.profile.get());
    await db.repositories.profile.save({ ...profileDraftOf(profile), schoolKey });
  }
  return { db, ids };
}

const card = (title: string) => screen.getByRole("heading", { name: title, level: 2 }).parentElement as HTMLElement;

describe("états", () => {
  it("ouverture, mode secours, erreur de lecture puis « Réessayer »", async () => {
    const { unmount } = renderWith(new Promise(() => undefined));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Réglages de l'horaire");
    expect(screen.getByRole("link", { name: "Horaire" })).toHaveAttribute("href", "/schedule");
    unmount();
    const rescue = { status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() } as const;
    const second = renderWith(Promise.resolve(rescue));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tes données ne peuvent pas être ouvertes");
    second.unmount();
    const { db } = await device();
    vi.spyOn(db, "readDataset").mockRejectedValueOnce(new Error("panne"));
    renderWith(Promise.resolve(db));
    expect(await screen.findByRole("alert")).toHaveTextContent("L'horaire n'a pas pu être lu.");
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { name: "Plages horaires", level: 2 })).toBeInTheDocument();
  });
});

describe("semaine A/B", () => {
  it("inconnue, puis choisie dans la feuille", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Semaine A ou B", level: 2 });
    expect(card("Semaine A ou B")).toHaveTextContent("pas encore indiquée");
    expect(card("Semaine A ou B")).toHaveTextContent("vacances comprises");
    await userEvent.click(screen.getByRole("button", { name: "Choisir la semaine A ou B" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Une semaine B" }));
    expect(await screen.findByText("Cette semaine : semaine B.")).toBeInTheDocument();
    expect((await db.repositories.settings.get())?.weekAReference).toBe("2026-11-23");
  });

  it("corrections datées : listées, la lettre de cette semaine les suit ; « Retirer » puis « Annuler » ; refus", async () => {
    const { db } = await device();
    await setWeekLetter(db, "2026-10-05" as never, "A");
    await setWeekLetter(db, "2027-01-04" as never, "A");
    await setWeekLetter(db, "2026-10-26" as never, "A"); // sans correction : semaine B
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Corrections", level: 3 });
    const weekCard = card("Semaine A ou B");
    // 30 novembre : 5 semaines après la correction du 26 octobre (A) → B
    expect(weekCard).toHaveTextContent("Cette semaine : semaine B.");
    expect(within(weekCard).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Dès le 26.10.2026 : semaine ARetirer", "Dès le 04.01.2027 : semaine ARetirer"]);
    await userEvent.click(within(weekCard).getByRole("button", { name: "Retirer la correction du 26.10.2026" }));
    expect(await screen.findByText("Correction du 26.10.2026 retirée.")).toBeInTheDocument();
    expect(await screen.findByText("Cette semaine : semaine A.")).toBeInTheDocument();
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "A" }]);
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText("Cette semaine : semaine B.")).toBeInTheDocument();
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2026-10-26", letter: "A" }, { from: "2027-01-04", letter: "A" }]);
    // Refus : rien n'est retiré
    vi.spyOn(db.repositories.settings, "save").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await userEvent.click(within(weekCard).getByRole("button", { name: "Retirer la correction du 04.01.2027" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toHaveLength(2);
  });
});

describe("plages horaires", () => {
  it("vérifiées (André-Chavanne) : liste avec pauses ; modifier ; revenir aux plages de l'école", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Plages horaires", level: 2 });
    const slots = card("Plages horaires");
    expect(slots).toHaveTextContent("Plages horaires vérifiées de Collège et École de commerce André-Chavanne.");
    const list = within(slots).getByRole("list", { name: "Plages horaires" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(11);
    expect(list).toHaveTextContent("H18h15–9h00H29h05–9h50");
    expect(within(list).getAllByText(/^Pause/).map((x) => x.textContent)).toEqual(["Pause · 20 min", "Pause · 15 min"]);
    expect(within(slots).queryByRole("button", { name: "Ces plages sont justes" })).toBeNull();
    expect(within(slots).queryByRole("button", { name: "Revenir aux plages de l'école" })).toBeNull();

    await userEvent.click(within(slots).getByRole("button", { name: "Modifier les plages" }));
    const form = await screen.findByRole("form", { name: "Plages horaires" });
    const firstStart = within(form).getByRole("textbox", { name: "Début H1" });
    expect(firstStart).toHaveValue("8h15");
    await userEvent.clear(firstStart);
    await userEvent.type(firstStart, "7h50");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Plages horaires enregistrées.")).toBeInTheDocument();
    await waitFor(() => expect(card("Plages horaires")).toHaveTextContent("Tes plages horaires, enregistrées par toi."));
    expect(card("Plages horaires")).toHaveTextContent("H17h50–9h00");

    await userEvent.click(screen.getByRole("button", { name: "Revenir aux plages de l'école" }));
    expect(await screen.findByText("Plages de l'école de nouveau proposées.")).toBeInTheDocument();
    await waitFor(() => expect(card("Plages horaires")).toHaveTextContent("Plages horaires vérifiées"));
  });

  it("à confirmer (données des années précédentes) : signalées, puis confirmées par l'élève", async () => {
    const { db } = await device("voltaire");
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Plages horaires", level: 2 });
    expect(card("Plages horaires")).toHaveTextContent("données des années précédentes, à confirmer");
    await userEvent.click(screen.getByRole("button", { name: "Ces plages sont justes" }));
    expect(await screen.findByText("Plages horaires confirmées.")).toBeInTheDocument();
    const [set] = await db.repositories.lessonSlotSets.listBySchool("voltaire" as never);
    expect(set).toMatchObject({ confirmedByUser: true });
    await waitFor(() => expect(card("Plages horaires")).toHaveTextContent("Tes plages horaires, enregistrées par toi."));
  });

  it("aucune plage connue : générateur, retrait et ajout d'une plage, contrôles, enregistrement", async () => {
    const { db } = await device("calvin");
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Plages horaires", level: 2 });
    expect(card("Plages horaires")).toHaveTextContent("Aucune plage horaire connue pour ton école");
    expect(within(card("Plages horaires")).queryByRole("list")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Saisir les plages" }));
    const form = await screen.findByRole("form", { name: "Plages horaires" });
    expect(form).toHaveTextContent("Aucune plage pour l'instant.");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Ajoute au moins une plage.");

    await userEvent.click(within(form).getByRole("button", { name: "Générer" }));
    expect(within(form).getByText(/Heure de la première plage/)).toBeInTheDocument();
    await userEvent.type(within(form).getByRole("textbox", { name: "Première plage" }), "8h00");
    await userEvent.type(within(form).getByRole("textbox", { name: "Nombre de plages" }), "3");
    await userEvent.type(within(form).getByRole("textbox", { name: "Durée (minutes)" }), "45");
    await userEvent.type(within(form).getByRole("textbox", { name: "Entre 2 plages (minutes)" }), "5");
    await userEvent.click(within(form).getByRole("button", { name: "Générer" }));
    expect(within(form).getByRole("textbox", { name: "Fin H3" })).toHaveValue("10h25");
    await userEvent.click(within(form).getByRole("button", { name: "Retirer la plage H2" }));
    expect(within(form).queryByRole("textbox", { name: "Fin H3" })).toBeNull();
    await userEvent.click(within(form).getByRole("button", { name: "＋ Ajouter une plage" }));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Plage 3 : heure incomplète");
    await userEvent.type(within(form).getByRole("textbox", { name: "Début H3" }), "10h30");
    await userEvent.type(within(form).getByRole("textbox", { name: "Fin H3" }), "11h15");

    const spy = vi.spyOn(db.ctx.db.table("lessonSlotSets"), "add").mockRejectedValueOnce(new DOMException("plein", "QuotaExceededError"));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");
    spy.mockRestore();
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Plages horaires enregistrées.")).toBeInTheDocument();
    const [set] = await db.repositories.lessonSlotSets.listBySchool("calvin" as never);
    expect(set?.slots).toEqual([
      { name: "H1", start: "08:00", end: "08:45" },
      { name: "H2", start: "09:40", end: "10:25" },
      { name: "H3", start: "10:30", end: "11:15" },
    ]);
  });

  it("feuille des plages : « Annuler » ne change rien ; confirmation refusée : message", async () => {
    const { db } = await device("voltaire");
    vi.spyOn(db.repositories.lessonSlotSets, "create").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Plages horaires", level: 2 });
    await userEvent.click(screen.getByRole("button", { name: "Modifier les plages" }));
    await userEvent.click(within(await screen.findByRole("form")).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Ces plages sont justes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");
    expect(await db.repositories.lessonSlotSets.list()).toEqual([]);
  });
});

describe("vacances saisies par l'élève", () => {
  it("liste, ajout (contrôles), suppression puis « Annuler »", async () => {
    const { db, ids } = await device();
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Vacances", level: 2 });
    const holidays = card("Vacances");
    expect(holidays).toHaveTextContent("Agendo ne connaît pas les dates officielles des vacances et n'en invente pas");
    expect(holidays).toHaveTextContent("Vacances de NoëlDu 21.12.2026 au 01.01.2027Saisies par toi");

    await userEvent.click(screen.getByRole("button", { name: "Ajouter des vacances" }));
    const form = await screen.findByRole("form", { name: "Ajouter des vacances" });
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Donne un nom à ces vacances.");
    await userEvent.type(within(form).getByRole("textbox", { name: "Nom" }), "Vacances de février");
    await userEvent.type(within(form).getByRole("textbox", { name: "Premier jour" }), "15.02.2027");
    await userEvent.type(within(form).getByRole("textbox", { name: "Dernier jour" }), "19.02.2027");
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("« Vacances de février » ajoutées.")).toBeInTheDocument();
    expect((await db.repositories.holidays.listChronological()).map((h) => [h.label, h.start, h.end, h.source])).toEqual([
      ["Vacances de Noël", "2026-12-21", "2027-01-01", "manual"],
      ["Vacances de février", "2027-02-15", "2027-02-19", "manual"],
    ]);

    await userEvent.click(screen.getByRole("button", { name: "Supprimer Vacances de Noël" }));
    expect(await screen.findByText("« Vacances de Noël » supprimées.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Supprimer Vacances de Noël" })).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByRole("button", { name: "Supprimer Vacances de Noël" })).toBeInTheDocument();
    expect(await db.repositories.holidays.get(ids.holiday.id)).toBeDefined();
  });

  it("vacances proposées par un profil : source affichée ; aucune vacances : dit clairement", async () => {
    const { db, ids } = await device();
    await db.repositories.holidays.update(ids.holiday.id, { source: "profile" });
    renderWith(Promise.resolve(db));
    expect(await screen.findByText("Proposées par le profil de l'école")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Supprimer Vacances de Noël" }));
    expect(await screen.findByText("Aucunes vacances saisies pour l'instant.")).toBeInTheDocument();
  });

  it("refus : ajout (stockage plein, saisie gardée), suppression, « Annuler » impossible ; « Annuler » de la feuille", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Vacances", level: 2 });
    await userEvent.click(screen.getByRole("button", { name: "Ajouter des vacances" }));
    const form = await screen.findByRole("form", { name: "Ajouter des vacances" });
    await userEvent.type(within(form).getByRole("textbox", { name: "Nom" }), "Pâques");
    await userEvent.type(within(form).getByRole("textbox", { name: "Premier jour" }), "29.03.2027");
    await userEvent.type(within(form).getByRole("textbox", { name: "Dernier jour" }), "09.04.2027");
    vi.spyOn(db.repositories.holidays, "create").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await userEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");
    expect(within(form).getByRole("textbox", { name: "Nom" })).toHaveValue("Pâques");
    await userEvent.click(within(form).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    vi.spyOn(db.repositories.holidays, "remove").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await userEvent.click(screen.getByRole("button", { name: "Supprimer Vacances de Noël" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("L'espace de stockage est plein");

    vi.spyOn(db.repositories.holidays, "restore").mockRejectedValueOnce(new RepositoryError("conflict", "x"));
    await userEvent.click(screen.getByRole("button", { name: "Supprimer Vacances de Noël" }));
    await screen.findByText("« Vacances de Noël » supprimées.");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText(/modifié entre-temps/)).toBeInTheDocument();
  });
});

describe("contrôle des vacances", () => {
  it("nom, dates au format suisse, ordre", () => {
    expect(checkHoliday({ label: "  Vacances   d'automne ", start: "2026-10-19", end: "2026-10-23" })).toEqual({ ok: true, value: { label: "Vacances d'automne", start: "2026-10-19", end: "2026-10-23" } });
    expect(checkHoliday({ label: "x".repeat(61), start: "2026-10-19", end: "2026-10-23" })).toMatchObject({ ok: false, error: expect.stringContaining("60 caractères") });
    expect(checkHoliday({ label: "A", start: "19.10", end: "2026-10-23" })).toMatchObject({ ok: false, error: expect.stringContaining("JJ.MM.AAAA") });
    expect(checkHoliday({ label: "A", start: "2026-10-23", end: "2026-10-19" })).toEqual({ ok: false, error: "Le dernier jour doit être après le premier." });
  });
});

describe("double envoi", () => {
  it("plages déjà enregistrées : remplacées une seule fois ; vacances : ajoutées une seule fois", async () => {
    const { db } = await device();
    renderWith(Promise.resolve(db));
    await screen.findByRole("heading", { name: "Plages horaires", level: 2 });
    for (const expected of ["7h50", "7h45"]) {
      await userEvent.click(within(card("Plages horaires")).getByRole("button", { name: "Modifier les plages" }));
      const form = await screen.findByRole("form", { name: "Plages horaires" });
      const firstStart = within(form).getByRole("textbox", { name: "Début H1" });
      await userEvent.clear(firstStart);
      await userEvent.type(firstStart, expected);
      fireEvent.submit(form);
      fireEvent.submit(form);
      await waitFor(() => expect(card("Plages horaires")).toHaveTextContent(`H1${expected}–9h00`));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    const sets = (await db.repositories.lessonSlotSets.list()).filter((s) => s.deletedAt === undefined);
    expect(sets).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Ajouter des vacances" }));
    const form = await screen.findByRole("form", { name: "Ajouter des vacances" });
    await userEvent.type(within(form).getByRole("textbox", { name: "Nom" }), "Pâques");
    await userEvent.type(within(form).getByRole("textbox", { name: "Premier jour" }), "29.03.2027");
    await userEvent.type(within(form).getByRole("textbox", { name: "Dernier jour" }), "09.04.2027");
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await screen.findByText("« Pâques » ajoutées.")).toBeInTheDocument();
    expect((await db.repositories.holidays.list()).filter((h) => h.label === "Pâques")).toHaveLength(1);
  });
});
