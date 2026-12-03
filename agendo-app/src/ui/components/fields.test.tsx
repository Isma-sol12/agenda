/* Champs de choix (étape 3.1) : liste déroulante native et groupe de boutons radio habillés */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SelectField } from "./SelectField";
import { ChoiceGroup } from "./ChoiceGroup";

describe("SelectField", () => {
  it("étiquette reliée, première ligne vide, choix transmis", async () => {
    const change = vi.fn();
    render(<SelectField label="Canton" placeholder="Choisis" options={[{ value: "ge", label: "Genève" }]} value="" onChange={(e) => change(e.target.value)} />);
    const select = screen.getByRole("combobox", { name: "Canton" });
    expect([...select.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Choisis", "Genève"]);
    expect(select).toHaveAttribute("aria-invalid", "false");
    expect(select).not.toHaveAttribute("aria-describedby");
    await userEvent.selectOptions(select, "ge");
    expect(change).toHaveBeenCalledWith("ge");
  });
  it("aide et erreur annoncées ; sans première ligne vide ; classe ajoutée", () => {
    render(<SelectField label="Canton" hint="Aide" error="Erreur" className="x" options={[{ value: "ge", label: "Genève" }]} value="ge" onChange={() => undefined} />);
    const select = screen.getByRole("combobox", { name: "Canton" });
    expect(select).toHaveAccessibleDescription("Aide Erreur");
    expect(select).toHaveAttribute("aria-invalid", "true");
    expect(select.className).toMatch(/ x$/);
    expect(select.querySelectorAll("option")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Erreur");
  });
});

describe("ChoiceGroup", () => {
  it("cartes : légende, rien de choisi d'office, icône décorative, détail", async () => {
    const change = vi.fn();
    render(<ChoiceGroup legend="Type" value={undefined} onChange={change} options={[{ value: "a", label: "Collège", icon: "🎓", detail: "4 ans" }, { value: "b", label: "ECG" }]} />);
    const group = screen.getByRole("group", { name: "Type" });
    expect(group).not.toHaveAttribute("aria-describedby");
    expect(group).toHaveAttribute("aria-invalid", "false");
    expect(screen.getAllByRole("radio").filter((r) => (r as HTMLInputElement).checked)).toHaveLength(0);
    expect(screen.getByRole("radio", { name: "Collège 4 ans" })).toBeInTheDocument();
    expect(screen.getByText("🎓")).toHaveAttribute("aria-hidden", "true");
    await userEvent.click(screen.getByRole("radio", { name: "ECG" }));
    expect(change).toHaveBeenCalledWith("b");
  });
  it("pastilles : valeur choisie, aide et erreur annoncées", () => {
    const { container } = render(<ChoiceGroup legend="Année" variant="chips" value={2} onChange={() => undefined} hint="Aide" error="Erreur" options={[{ value: 1, label: "1re" }, { value: 2, label: "2e" }]} />);
    expect(screen.getByRole("radio", { name: "2e" })).toBeChecked();
    expect(screen.getByRole("group", { name: "Année" })).toHaveAccessibleDescription("Aide Erreur");
    expect(screen.getByRole("group", { name: "Année" })).toHaveAttribute("aria-invalid", "true");
    expect(container.querySelector("[class*=chips]")).not.toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Erreur");
  });
});
