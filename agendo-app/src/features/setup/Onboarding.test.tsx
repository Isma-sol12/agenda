/* Premier lancement (étape 3.1) : une question à la fois, prénom facultatif, rien d'écrit avant « Terminer » */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { make } from "../../../tests/fixtures/domain";
import { ClockProvider } from "../../app/clock";
import { RepositoryError } from "../../db/errors";
import type { ReadyDatabase } from "../../db/open";
import { loadCatalog } from "../../profiles/catalog";
import { Onboarding } from "./Onboarding";

/** Valeur attendue (échoue clairement si elle manque). */
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("valeur attendue absente");
  return value;
}

const catalog = loadCatalog();
const NOW = () => new Date("2026-12-03T10:00:00.000Z");

function show(db: ReadyDatabase, props: Partial<Parameters<typeof Onboarding>[0]> = {}) {
  const onDone = vi.fn();
  render(
    <ClockProvider now={NOW}>
      <Onboarding db={db} catalog={catalog} existingSubjects={[]} onDone={onDone} {...props} />
    </ClockProvider>,
  );
  return onDone;
}

const heading = () => screen.getByRole("heading", { level: 1 });
const next = (name: RegExp | string = "Continuer") => userEvent.click(screen.getByRole("button", { name }));
const setDate = (label: string, value: string, index = 0) => fireEvent.change(screen.getAllByLabelText(label)[index] as HTMLElement, { target: { value } });

/** Étapes 1 à 5 remplies pour le Collège, André-Chavanne, 1re, deux périodes. */
async function fillUntilSubjects() {
  await next("Passer");
  await userEvent.selectOptions(screen.getByRole("combobox", { name: "Canton" }), "geneve");
  await userEvent.click(screen.getByRole("radio", { name: "Collège de Genève" }));
  await next();
  await userEvent.selectOptions(screen.getByRole("combobox", { name: "Établissement" }), "andre-chavanne");
  await userEvent.click(screen.getByRole("radio", { name: "1re" }));
  await next();
  setDate("Premier jour", "24.08.2026");
  setDate("Dernier jour", "25.06.2027");
  await next();
  await userEvent.click(screen.getByRole("radio", { name: "2" }));
  await next();
}

describe("premier lancement", () => {
  it("parcours complet : 6 étapes courtes, puis tout est enregistré en une fois", async () => {
    const db = await openReady(testEnv());
    const onDone = show(db);

    // 1. Prénom, facultatif
    expect(heading()).toHaveTextContent("Comment t'appelles-tu ?");
    expect(screen.getByText("Étape 1 sur 6")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Étape précédente" })).toBeNull();
    expect(screen.getByText(/Tout reste modifiable plus tard/)).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Prénom (facultatif)" }), "Léa");
    await next();

    // 2. Canton et type d'école ; le focus va sur le titre de l'étape
    expect(heading()).toHaveTextContent("Ton école");
    expect(heading()).toHaveFocus();
    await next();
    expect(screen.getByRole("alert")).toHaveTextContent("Choisis un canton.");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Canton" }), "geneve");
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("checked"))).toEqual([null, null, null]);
    await next();
    expect(screen.getByRole("alert")).toHaveTextContent("Choisis un type d'école.");
    await userEvent.click(screen.getByRole("radio", { name: "Collège de Genève" }));
    await next();

    // 3. Établissement, degré et ce qu'Agendo sait (statuts réels)
    expect(heading()).toHaveTextContent("Ton établissement");
    await next();
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Choisis ton établissement ou écris son nom.", "Choisis ton année d'études."]);
    // « Pas dans la liste » : nom à écrire ; revenir au choix vide l'efface
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Établissement" }), "__notListed");
    await userEvent.type(screen.getByRole("textbox", { name: "Nom de l'établissement" }), "Mon collège");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Établissement" }), "");
    expect(screen.queryByRole("textbox", { name: "Nom de l'établissement" })).toBeNull();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Établissement" }), "andre-chavanne");
    await userEvent.click(screen.getByRole("radio", { name: "1re" }));
    const rules = screen.getByRole("region", { name: "Ce qu'Agendo sait de ton école" });
    expect(rules).toHaveTextContent("Règles vérifiées : 10 · à confirmer : 5");
    await next();

    // 4. Dates de l'année (libellé seulement proposé)
    expect(heading()).toHaveTextContent("Ton année scolaire");
    const label = screen.getByRole("textbox", { name: "Nom de l'année" });
    expect(label).toHaveValue("2026-2027");
    await userEvent.clear(label);
    await next();
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Donne un nom à l'année.", "Indique une date.", "Indique une date."]);
    await userEvent.type(label, "Ma 1re");
    await userEvent.type(screen.getByLabelText("Premier jour"), "24082026");
    await userEvent.type(screen.getByLabelText("Dernier jour"), "25.06.2027");
    expect(screen.getByLabelText("Premier jour")).toHaveValue("24.08.2026");
    expect(screen.getByLabelText("Dernier jour")).toHaveValue("25.06.2027");
    await next();

    // 5. Périodes : aucune présélectionnée
    expect(heading()).toHaveTextContent("Tes périodes");
    expect(screen.getAllByRole("radio").filter((r) => (r as HTMLInputElement).checked)).toHaveLength(0);
    await next();
    expect(screen.getByRole("alert")).toHaveTextContent("Choisis le nombre de périodes.");
    await userEvent.click(screen.getByRole("radio", { name: "2" }));
    expect(screen.getByRole("group", { name: "Période 1" })).toBeInTheDocument();
    // Découpage proposé, affiché au format suisse
    expect(screen.getAllByLabelText("Début").map((f) => (f as HTMLInputElement).value)).toEqual(["24.08.2026", "24.01.2027"]);
    // Date de période impossible : erreur reliée à la période, on reste à l'étape
    setDate("Fin", "31.02.2027", 0);
    await next();
    const first = screen.getByRole("group", { name: "Période 1" });
    expect(first).toHaveAccessibleDescription("Dates de la période à compléter au format JJ.MM.AAAA.");
    expect(heading()).toHaveTextContent("Tes périodes");
    setDate("Fin", "29.01.2027", 0);
    setDate("Début", "01.02.2027", 1);
    await next();

    // 6. Matières : suggestions cochées, options non
    expect(heading()).toHaveTextContent("Tes matières");
    expect(screen.getByRole("checkbox", { name: "Mathématiques" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Latin" })).not.toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "Latin" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Musique" }));
    expect(await db.repositories.profile.get()).toBeUndefined();
    await next("Terminer · matières : 12");

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(await db.repositories.profile.get()).toMatchObject({ firstName: "Léa", schoolKey: "andre-chavanne", gradeLevel: 1, onboardingDoneAt: "2026-12-03T10:00:00.000Z" });
    const keys = (await db.repositories.subjects.list()).map((s) => s.catalogKey);
    expect(keys).toHaveLength(12);
    expect(keys).toContain("latin");
    expect(keys).not.toContain("musique");
    const [year] = await db.repositories.years.list();
    expect(year).toMatchObject({ label: "Ma 1re" });
    expect((await db.repositories.periods.listByYear(must(year).id)).map((p) => [p.start, p.end])).toEqual([
      ["2026-08-24", "2027-01-29"],
      ["2027-02-01", "2027-06-25"],
    ]);
  });

  it("prénom trop long : message, on reste à l'étape", async () => {
    show(await openReady(testEnv()));
    await userEvent.type(screen.getByRole("textbox", { name: "Prénom (facultatif)" }), "x".repeat(31));
    await next();
    expect(screen.getByRole("alert")).toHaveTextContent("30 caractères au maximum.");
    expect(heading()).toHaveTextContent("Comment t'appelles-tu ?");
  });

  it("retour en arrière : réponses gardées ; chaque étape repart du haut de l'écran", async () => {
    const scroll = vi.spyOn(window, "scrollTo");
    show(await openReady(testEnv()));
    expect(scroll).not.toHaveBeenCalled();
    await next("Passer");
    expect(scroll).toHaveBeenCalledWith(0, 0);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Canton" }), "geneve");
    await userEvent.click(screen.getByRole("button", { name: "Étape précédente" }));
    expect(heading()).toHaveTextContent("Comment t'appelles-tu ?");
    await next("Passer");
    expect(screen.getByRole("combobox", { name: "Canton" })).toHaveValue("geneve");
  });

  it("autre canton, établissement saisi, matière créée et personnalisée", async () => {
    const db = await openReady(testEnv());
    const onDone = show(db);
    await next("Passer");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Canton" }), "other");
    expect(screen.getByRole("radio", { name: "Autre" })).toBeChecked();
    await next();
    await userEvent.type(screen.getByRole("textbox", { name: "Nom de l'établissement" }), "Lycée du Lac");
    await userEvent.click(screen.getByRole("radio", { name: "5e" }));
    expect(screen.getByRole("region", { name: "Ce qu'Agendo sait de ton école" })).toHaveTextContent("Aucune règle connue");
    await next();
    setDate("Premier jour", "01.09.2026");
    setDate("Dernier jour", "30.06.2027");
    await next();
    await userEvent.click(screen.getByRole("radio", { name: "1" }));
    await next();
    expect(screen.queryByRole("heading", { name: "Suggestions" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Ajouter une matière" }));
    const sheet = screen.getByRole("dialog");
    await userEvent.type(within(sheet).getByRole("textbox", { name: "Nom" }), "Robotique");
    await userEvent.click(within(sheet).getByRole("button", { name: "Valider" }));
    expect(screen.getByText("Robotique")).toBeInTheDocument();
    // Valider la feuille n'envoie PAS l'étape (portail : l'événement React remonte quand même)
    expect(onDone).not.toHaveBeenCalled();
    expect(await db.repositories.profile.get()).toBeUndefined();
    await next("Terminer · matières : 1");
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(await db.repositories.profile.get()).toMatchObject({ cantonKey: "other", schoolTypeKey: "autre", customSchoolName: "Lycée du Lac", gradeLevel: 5 });
    expect((await db.repositories.subjects.list()).map((s) => s.customName)).toEqual(["Robotique"]);
  });

  it("erreur d'enregistrement : message, réponses gardées, rien d'écrit ; nouvel essai réussi", async () => {
    const db = await openReady(testEnv());
    const onDone = show(db);
    await fillUntilSubjects();
    const savePlan = vi.spyOn(db.repositories.years, "savePlan").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await next(/^Terminer/);
    expect(await screen.findByRole("alert")).toHaveTextContent("Espace de stockage plein : rien n'a été enregistré.");
    expect(onDone).not.toHaveBeenCalled();
    expect(await db.repositories.profile.get()).toBeUndefined();
    savePlan.mockRestore();
    await next(/^Terminer/);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it("reprise : réponses déjà enregistrées reprises ; matières existantes gardées, jamais dupliquées", async () => {
    const db = await openReady(testEnv());
    const maths = make.subject({ catalogKey: "maths" });
    const onDone = show(db, {
      existingSubjects: [maths],
      initial: {
        firstName: "Bao",
        school: { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "calvin", customSchoolName: "", gradeLevel: 2 },
        year: { label: "2026-2027", start: "2026-08-24", end: "2027-06-25", periods: [{ start: "2026-08-24", end: "2027-06-25" }] },
      },
    });
    expect(screen.getByRole("textbox", { name: "Prénom (facultatif)" })).toHaveValue("Bao");
    for (let i = 0; i < 5; i++) await next();
    expect(screen.getByRole("checkbox", { name: /Mathématiques/ })).toBeDisabled();
    expect(screen.getByText("déjà ajoutée")).toBeInTheDocument();
    expect(screen.getByText("Matières déjà enregistrées et conservées : 1.")).toBeInTheDocument();
    await next(/^Terminer/);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect((await db.repositories.subjects.list()).filter((s) => s.catalogKey === "maths")).toHaveLength(0);
  });
});
