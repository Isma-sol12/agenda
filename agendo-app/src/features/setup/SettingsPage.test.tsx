/* Réglages (étape 3.1) : tout se modifie sans réinitialiser, sans perte de matières, cours, devoirs ni notes */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { draftOf, openReady, testEnv } from "../../../tests/fixtures/db";
import { make } from "../../../tests/fixtures/domain";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import type { OpenResult, ReadyDatabase } from "../../db/open";
import type { Color, Icon, LocalDate, Timestamp } from "../../domain/schemas/common";
import { loadCatalog } from "../../profiles/catalog";
import { ToastProvider } from "../../ui/components/Toast";
import { completeSetup, setupErrorMessage, type SetupDraft } from "./save";
import { schoolSummary, SettingsPage } from "./SettingsPage";

/** Valeur attendue (échoue clairement si elle manque). */
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("valeur attendue absente");
  return value;
}

const d = (s: string) => s as LocalDate;
const NOW = "2026-09-01T08:00:00.000Z" as Timestamp;
const DRAFT: SetupDraft = {
  firstName: "Léa",
  school: { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "andre-chavanne", gradeLevel: 1 },
  year: { label: "2026-2027", start: d("2026-08-24"), end: d("2027-06-25"), periods: [{ start: d("2026-08-24"), end: d("2027-01-29") }, { start: d("2027-02-01"), end: d("2027-06-25") }] },
  subjects: [{ catalogKey: "maths", color: "#22D3EE" as Color, icon: "📐" as Icon }],
};

function renderWith(opening: Promise<OpenResult>) {
  return render(
    <MemoryRouter>
      <DatabaseProvider opening={opening}>
        <ClockProvider now={() => new Date("2026-12-03T10:00:00.000Z")}>
          <ToastProvider>
            <SettingsPage />
          </ToastProvider>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

async function configured(draft: SetupDraft = DRAFT) {
  const db = await openReady(testEnv());
  await completeSetup(db, draft, NOW);
  renderWith(Promise.resolve(db));
  await screen.findByText(/Corrige ta configuration/);
  return db;
}

const row = (title: string) => screen.getByRole("heading", { level: 2, name: title }).closest("div[class]")?.parentElement as HTMLElement;
const dialog = () => screen.getByRole("dialog");
const saveIn = () => userEvent.click(within(dialog()).getByRole("button", { name: "Enregistrer" }));

/** Tout ce qui ne fait pas partie de la configuration : doit rester identique. */
async function userData(db: ReadyDatabase) {
  const r = db.repositories;
  return { subjects: await r.subjects.list(), courses: await r.courses.list(), homework: await r.homework.list(), grades: await r.grades.list() };
}

describe("Réglages : états", () => {
  it("ouverture de la base, mode secours", async () => {
    const { unmount } = renderWith(new Promise(() => undefined));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Réglages");
    expect(screen.getByText("Ouverture des données…")).toBeInTheDocument();
    unmount();
    const rescue = { status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() } as const;
    renderWith(Promise.resolve(rescue));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tes données ne peuvent pas être ouvertes");
  });
  it("configuration pas encore faite", async () => {
    renderWith(Promise.resolve(await openReady(testEnv())));
    expect(await screen.findByRole("heading", { name: "Configuration pas encore faite" })).toBeInTheDocument();
  });
  it("lecture impossible : message et « Réessayer »", async () => {
    const db = await openReady(testEnv());
    await completeSetup(db, DRAFT, NOW);
    const get = vi.spyOn(db.repositories.profile, "get").mockRejectedValueOnce(new Error("lecture"));
    renderWith(Promise.resolve(db));
    expect(await screen.findByText("Impossible de lire ta configuration. Rien n'a été modifié.")).toBeInTheDocument();
    get.mockRestore();
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText(/Corrige ta configuration/)).toBeInTheDocument();
  });
});

describe("Réglages : résumé", () => {
  it("prénom, école, année, matières ; lien vers les matières ; pas de réinitialisation", async () => {
    await configured();
    expect(row("Prénom")).toHaveTextContent("Léa");
    expect(row("École")).toHaveTextContent("Collège et École de commerce André-Chavanne · Collège de Genève · 1re · Genève");
    expect(row("Année et périodes")).toHaveTextContent("2026-2027 · périodes : 2");
    expect(row("Matières")).toHaveTextContent("1 matière(s)");
    expect(screen.getByRole("link", { name: "Voir et gérer mes matières" })).toHaveAttribute("href", "/subjects");
    expect(screen.getByText(/Pas besoin de réinitialiser/)).toBeInTheDocument();
  });
  it("résumé de l'école : nom saisi, autre canton, clés inconnues affichées telles quelles", () => {
    const catalog = loadCatalog();
    expect(schoolSummary(catalog, make.profile({ cantonKey: "other", schoolTypeKey: "autre", schoolKey: undefined, customSchoolName: "Lycée", gradeLevel: 3 }))).toEqual({ name: "Lycée", detail: "Autre · 3e · Autre canton" });
    expect(schoolSummary(catalog, make.profile({ cantonKey: "jura", schoolTypeKey: "inconnu", schoolKey: "x" }))).toEqual({ name: "x", detail: "inconnu · 3e · jura" });
  });
});

describe("Réglages : sauvegarde (étape 3.2)", () => {
  it("dernier export : jamais, puis la date au format suisse ; lien vers l'écran Sauvegarde", async () => {
    const db = await configured();
    const backup = row("Sauvegarde");
    expect(backup).toHaveTextContent("Jamais : exporte tes données pour les mettre à l'abri.");
    expect(within(backup).getByRole("link", { name: "Ouvrir la sauvegarde" })).toHaveAttribute("href", "/settings/backup");
    const settings = await db.repositories.settings.get();
    await db.repositories.settings.save({ language: "fr", theme: "auto", currentYearId: settings?.currentYearId, lastBackupAt: new Date(2026, 10, 20, 16, 30).toISOString() } as never);
    await waitFor(() => expect(row("Sauvegarde")).toHaveTextContent("Le 20.11.2026 à 16:30"));
  });
  it("ligne « Horaire et vacances » (étape 3.3) : lien vers les réglages de l'horaire", async () => {
    await configured();
    const schedule = row("Horaire et vacances");
    expect(schedule).toHaveTextContent("Semaine A/B, plages horaires, vacances");
    expect(within(schedule).getByRole("link", { name: "Ouvrir : horaire et vacances" })).toHaveAttribute("href", "/schedule/settings");
  });
});

describe("Réglages : apparence", () => {
  it("automatique au départ ; choisir Sombre l'enregistre sans toucher aux autres réglages", async () => {
    const db = await configured();
    const before = await db.repositories.settings.get();
    const group = within(screen.getByRole("group", { name: "Apparence" }));
    expect(group.getByRole("radio", { name: "Automatique" })).toBeChecked();
    await userEvent.click(group.getByRole("radio", { name: "Sombre" }));
    await waitFor(() => expect(group.getByRole("radio", { name: "Sombre" })).toBeChecked());
    expect(await db.repositories.settings.get()).toMatchObject({ theme: "dark", language: "fr", currentYearId: must(before).currentYearId });
  });
  it("enregistrement impossible : un message, et le choix affiché reste celui qui est enregistré", async () => {
    const db = await configured();
    vi.spyOn(db.repositories.settings, "save").mockRejectedValueOnce(new Error("disque"));
    const group = within(screen.getByRole("group", { name: "Apparence" }));
    await userEvent.click(group.getByRole("radio", { name: "Clair" }));
    expect(await screen.findByText(setupErrorMessage(new Error("disque")))).toBeInTheDocument();
    expect(group.getByRole("radio", { name: "Automatique" })).toBeChecked();
  });
});

describe("Réglages : modifier sans rien perdre", () => {
  it("prénom : effacé (facultatif) puis trop long refusé ; annuler ne change rien", async () => {
    const db = await configured();
    await userEvent.click(screen.getByRole("button", { name: "Modifier le prénom" }));
    await userEvent.clear(within(dialog()).getByRole("textbox", { name: "Prénom (facultatif)" }));
    await saveIn();
    expect(await screen.findByText("Modification enregistrée.")).toBeInTheDocument();
    await waitFor(() => expect(row("Prénom")).toHaveTextContent("Non renseigné (facultatif)"));
    expect(await db.repositories.profile.get()).toMatchObject({ schoolKey: "andre-chavanne", onboardingDoneAt: NOW });

    await userEvent.click(screen.getByRole("button", { name: "Modifier le prénom" }));
    await userEvent.type(within(dialog()).getByRole("textbox", { name: "Prénom (facultatif)" }), "x".repeat(31));
    await saveIn();
    expect(within(dialog()).getByRole("alert")).toHaveTextContent("30 caractères au maximum.");
    await userEvent.click(within(dialog()).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await db.repositories.profile.get()).not.toHaveProperty("firstName");
  });

  it("école : changée sans toucher aux matières, cours, devoirs ni notes ; règles affichées avec leur statut", async () => {
    const db = await configured();
    const maths = must((await db.repositories.subjects.list())[0]);
    const [period] = await db.repositories.periods.list();
    await db.repositories.grades.create(draftOf(make.grade({ subjectId: maths.id, periodId: must(period).id, date: "2026-10-02" })));
    const before = await userData(db);

    await userEvent.click(screen.getByRole("button", { name: "Modifier l'école" }));
    expect(within(dialog()).getByText(/Changer d'école ne supprime aucune matière/)).toBeInTheDocument();
    await userEvent.click(within(dialog()).getByRole("radio", { name: "École de culture générale (ECG)" }));
    expect(within(dialog()).getByRole("region", { name: "Ce qu'Agendo sait de ton école" })).toHaveTextContent("Aucune règle vérifiée pour l'instant (18 à confirmer)");
    await saveIn();
    expect(within(dialog()).getByRole("alert")).toHaveTextContent("Choisis ton établissement ou écris son nom.");
    await userEvent.selectOptions(within(dialog()).getByRole("combobox", { name: "Établissement" }), "ella-maillart");
    await saveIn();
    await waitFor(() => expect(row("École")).toHaveTextContent("ECG Ella-Maillart"));
    expect(await userData(db)).toEqual(before);
    expect(await db.repositories.profile.get()).toMatchObject({ firstName: "Léa", schoolTypeKey: "geneve-ecg", gradeLevel: 1, onboardingDoneAt: NOW });
  });

  it("école : type à rechoisir après un changement de canton (champs suivants masqués)", async () => {
    await configured();
    await userEvent.click(screen.getByRole("button", { name: "Modifier l'école" }));
    await userEvent.selectOptions(within(dialog()).getByRole("combobox", { name: "Canton" }), "suisse");
    expect(within(dialog()).getByRole("radio", { name: "Secondaire II" })).toBeChecked();
    await userEvent.selectOptions(within(dialog()).getByRole("combobox", { name: "Canton" }), "geneve");
    expect(within(dialog()).queryByRole("radio", { name: "1re" })).toBeNull();
  });

  it("année : une période ajoutée ; les notes restent dans leur période", async () => {
    const db = await configured();
    const maths = must((await db.repositories.subjects.list())[0]);
    const periods = await db.repositories.periods.list();
    const first = must(periods.find((p) => p.order === 1));
    const grade = await db.repositories.grades.create(draftOf(make.grade({ subjectId: maths.id, periodId: first.id, date: "2026-10-02" })));

    await userEvent.click(screen.getByRole("button", { name: "Modifier l'année et les périodes" }));
    expect(within(dialog()).getByRole("textbox", { name: "Nom de l'année" })).toHaveValue("2026-2027");
    await userEvent.click(within(dialog()).getByRole("radio", { name: "3" }));
    await saveIn();
    await waitFor(() => expect(row("Année et périodes")).toHaveTextContent("périodes : 3"));
    expect(await db.repositories.grades.get(grade.id)).toMatchObject({ periodId: first.id });
  });

  it("année : retirer une période qui a des notes est refusé, rien n'est écrit, la feuille reste ouverte", async () => {
    const db = await configured();
    const maths = must((await db.repositories.subjects.list())[0]);
    const second = must((await db.repositories.periods.list()).find((p) => p.order === 2));
    await db.repositories.grades.create(draftOf(make.grade({ subjectId: maths.id, periodId: second.id, date: "2027-03-02" })));
    const before = await db.repositories.periods.list();

    await userEvent.click(screen.getByRole("button", { name: "Modifier l'année et les périodes" }));
    await userEvent.click(within(dialog()).getByRole("radio", { name: "1" }));
    await saveIn();
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Une période qui contient des notes ne peut pas être retirée.");
    expect(await db.repositories.periods.list()).toEqual(before);
    expect(within(dialog()).getByRole("button", { name: "Enregistrer" })).toBeEnabled();
  });

  it("année : dates affichées JJ.MM.AAAA ; date en cours de frappe sans effet sur les périodes ; invalide signalée", async () => {
    const db = await configured();
    await userEvent.click(screen.getByRole("button", { name: "Modifier l'année et les périodes" }));
    expect(within(dialog()).getByLabelText("Premier jour")).toHaveValue("24.08.2026");
    expect(within(dialog()).getAllByLabelText("Fin").map((f) => (f as HTMLInputElement).value)).toEqual(["29.01.2027", "25.06.2027"]);
    const end = within(dialog()).getByLabelText("Dernier jour");
    await userEvent.type(end, "{backspace}");
    expect(end).toHaveValue("25.06.202");
    // Les dates des périodes ne sont pas redécoupées par une date incomplète
    expect(within(dialog()).getAllByLabelText("Fin").map((f) => (f as HTMLInputElement).value)).toEqual(["29.01.2027", "25.06.2027"]);
    await saveIn();
    expect(within(dialog()).getAllByRole("alert")[0]).toHaveTextContent("Date invalide : écris-la au format JJ.MM.AAAA");
    fireEvent.change(end, { target: { value: "" } });
    await saveIn();
    expect(within(dialog()).getAllByRole("alert")[0]).toHaveTextContent("Indique une date.");
    // Corrigée : enregistrée en AAAA-MM-JJ
    fireEvent.change(end, { target: { value: "30.06.2027" } });
    fireEvent.change(within(dialog()).getAllByLabelText("Fin")[1] as HTMLElement, { target: { value: "30.06.2027" } });
    await saveIn();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [year] = await db.repositories.years.list();
    expect(year).toMatchObject({ start: "2026-08-24", end: "2027-06-30" });
  });

  it("aucune année : en ajouter une, qui devient l'année affichée", async () => {
    const db = await openReady(testEnv());
    await db.repositories.profile.save({ cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "calvin", gradeLevel: 2, onboardingDoneAt: NOW });
    renderWith(Promise.resolve(db));
    expect(await screen.findByText("Aucune année enregistrée")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ajouter une année" }));
    expect(within(dialog()).getByRole("textbox", { name: "Nom de l'année" })).toHaveValue("2026-2027");
    fireEvent.change(within(dialog()).getByLabelText("Premier jour"), { target: { value: "24.08.2026" } });
    fireEvent.change(within(dialog()).getByLabelText("Dernier jour"), { target: { value: "25.06.2027" } });
    await userEvent.click(within(dialog()).getByRole("radio", { name: "2" }));
    await saveIn();
    await waitFor(() => expect(row("Année et périodes")).toHaveTextContent("2026-2027 · périodes : 2"));
    const [year] = await db.repositories.years.list();
    expect(await db.repositories.settings.get()).toMatchObject({ currentYearId: must(year).id });
  });

  it("matières : ajout depuis le catalogue, sans doublon ; rien de coché = rien à enregistrer", async () => {
    const db = await configured();
    await userEvent.click(screen.getByRole("button", { name: "Ajouter des matières" }));
    expect(within(dialog()).getByRole("button", { name: "Ajouter · matières : 0" })).toBeDisabled();
    expect(within(dialog()).getByRole("checkbox", { name: /Mathématiques/ })).toBeDisabled();
    expect(within(dialog()).getByRole("checkbox", { name: "Français" })).not.toBeChecked();
    await userEvent.click(within(dialog()).getByRole("checkbox", { name: "Français" }));
    await userEvent.click(within(dialog()).getByRole("checkbox", { name: "Latin" }));
    await userEvent.click(within(dialog()).getByRole("button", { name: "Ajouter · matières : 2" }));
    await waitFor(() => expect(row("Matières")).toHaveTextContent("3 matière(s)"));
    expect((await db.repositories.subjects.list()).map((s) => s.catalogKey).sort()).toEqual(["francais", "latin", "maths"]);
  });

  it("erreur de stockage : message, feuille ouverte, nouvel essai possible", async () => {
    const db = await configured();
    vi.spyOn(db.repositories.subjects, "create").mockRejectedValueOnce(Object.assign(new Error("quota"), { name: "QuotaExceededError" }));
    await userEvent.click(screen.getByRole("button", { name: "Ajouter des matières" }));
    await userEvent.click(within(dialog()).getByRole("checkbox", { name: "Latin" }));
    await userEvent.click(within(dialog()).getByRole("button", { name: "Ajouter · matières : 1" }));
    await waitFor(() => expect(within(dialog()).getAllByRole("alert").map((a) => a.textContent)).toContain("Espace de stockage plein : rien n'a été enregistré."));
    await userEvent.click(within(dialog()).getByRole("button", { name: "Ajouter · matières : 1" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((await db.repositories.subjects.list()).map((s) => s.catalogKey).sort()).toEqual(["latin", "maths"]);
  });
});
