/* Choix des matières (étape 3.1) : cocher, personnaliser, créer, retirer — rien n'est écrit ici */
import { describe, expect, it } from "vitest";
import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { make } from "../../../tests/fixtures/domain";
import { loadCatalog } from "../../profiles/catalog";
import type { Color, Icon } from "../../domain/schemas/common";
import { AppearanceFields } from "../subjects/AppearanceFields";
import { subjectChoices } from "../subjects/subjects";
import { catalogPicks } from "./setup";
import { initialSelection, selectedChoices, SubjectPicker, type SubjectSelection } from "./SubjectPicker";

const catalog = loadCatalog();
const picks = catalogPicks(catalog.schoolTypes.get("geneve-college"), 1, [make.subject({ catalogKey: "musique" })]);
let latest: SubjectSelection = { picked: {}, created: [] };

function Harness() {
  const [selection, setSelection] = useState<SubjectSelection>(() => initialSelection(picks, false));
  latest = selection;
  return <SubjectPicker picks={picks} selection={selection} onChange={setSelection} />;
}

const sheet = () => screen.getByRole("dialog");

describe("SubjectPicker", () => {
  it("sélection de départ : principales cochées sur demande, jamais une matière déjà ajoutée", () => {
    const pre = initialSelection(picks, true);
    expect(Object.keys(pre.picked)).toContain("maths");
    expect(Object.keys(pre.picked)).not.toContain("musique");
    expect(Object.keys(pre.picked)).not.toContain("latin");
    expect(initialSelection(picks, false).picked).toEqual({});
    // Une matière déjà ajoutée n'est jamais rendue, même cochée par erreur
    expect(selectedChoices(picks, { picked: { musique: { catalogKey: "musique", color: "#22D3EE" as Color, icon: "🎵" as Icon } }, created: [] })).toEqual([]);
  });

  it("personnaliser une matière du catalogue : nom, couleur ; la coche suit ; reprise des choix ; annuler", async () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Personnaliser Musique" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Personnaliser Mathématiques" }));
    expect(sheet()).toHaveAccessibleName("Personnaliser Mathématiques");
    expect(within(sheet()).getByText("Laisse vide pour garder « Mathématiques ».")).toBeInTheDocument();
    await userEvent.type(within(sheet()).getByRole("textbox", { name: "Nom" }), "Maths renforcées");
    const colors = within(sheet()).getAllByRole("radio").filter((r) => r.closest("fieldset")?.textContent?.includes("Couleur"));
    await userEvent.click(colors[3] as HTMLElement);
    await userEvent.click(within(sheet()).getByRole("button", { name: "Valider" }));
    expect(screen.getByRole("checkbox", { name: "Maths renforcées" })).toBeChecked();
    expect(latest.picked.maths).toMatchObject({ catalogKey: "maths", customName: "Maths renforcées" });

    // La feuille reprend les choix ; nom vidé = nom du catalogue
    await userEvent.click(screen.getByRole("button", { name: "Personnaliser Maths renforcées" }));
    expect(within(sheet()).getByRole("textbox", { name: "Nom" })).toHaveValue("Maths renforcées");
    await userEvent.clear(within(sheet()).getByRole("textbox", { name: "Nom" }));
    await userEvent.click(within(sheet()).getByRole("button", { name: "Valider" }));
    expect(latest.picked.maths).not.toHaveProperty("customName");

    await userEvent.click(screen.getByRole("button", { name: "Personnaliser Latin" }));
    await userEvent.click(within(sheet()).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Latin" })).not.toBeChecked();

    await userEvent.click(screen.getByRole("checkbox", { name: "Mathématiques" }));
    expect(latest.picked).toEqual({});
  });

  it("créer une matière : nom obligatoire, 40 caractères au plus ; retirer", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Ajouter une matière" }));
    expect(sheet()).toHaveAccessibleName("Nouvelle matière");
    await userEvent.click(within(sheet()).getByRole("button", { name: "Valider" }));
    expect(within(sheet()).getByRole("alert")).toHaveTextContent("Donne un nom à la matière.");
    await userEvent.type(within(sheet()).getByRole("textbox", { name: "Nom" }), "x".repeat(41));
    await userEvent.click(within(sheet()).getByRole("button", { name: "Valider" }));
    expect(within(sheet()).getByRole("alert")).toHaveTextContent("Le nom est trop long (40 caractères maximum).");
    await userEvent.clear(within(sheet()).getByRole("textbox", { name: "Nom" }));
    await userEvent.type(within(sheet()).getByRole("textbox", { name: "Nom" }), "  Robotique ");
    await userEvent.click(within(sheet()).getByRole("button", { name: "Valider" }));
    expect(latest.created).toEqual([expect.objectContaining({ customName: "Robotique" })]);
    await userEvent.click(screen.getByRole("button", { name: "Retirer Robotique" }));
    expect(latest.created).toEqual([]);
  });

  it("aucune suggestion : seule la création reste proposée", () => {
    render(<SubjectPicker picks={[]} selection={{ picked: {}, created: [] }} onChange={() => undefined} />);
    expect(screen.queryByRole("heading", { name: "Suggestions" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Options" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ajouter une matière" })).toBeInTheDocument();
  });
});

describe("AppearanceFields", () => {
  it("une couleur et une icône hors palette (ancienne matière) restent proposées et choisies", () => {
    const choices = subjectChoices(catalog);
    render(<AppearanceFields choices={choices} color={"#123456" as Color} icon={"🦄" as Icon} onColor={() => undefined} onIcon={() => undefined} />);
    const checked = screen.getAllByRole("radio").filter((r) => (r as HTMLInputElement).checked);
    expect(checked).toHaveLength(2);
    expect(screen.getAllByRole("radio")).toHaveLength(choices.colors.length + choices.icons.length + 2);
  });
});
