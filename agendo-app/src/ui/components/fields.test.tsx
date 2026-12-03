/* Champs de choix (étape 3.1) : liste déroulante native et groupe de boutons radio habillés */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SelectField } from "./SelectField";
import { ChoiceGroup } from "./ChoiceGroup";
import { DateField } from "./DateField";
import { TimeField } from "./TimeField";
import { useState } from "react";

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

describe("DateField (JJ.MM.AAAA)", () => {
  function Harness({ initial = "", onValue }: { initial?: string; onValue: (v: string) => void }) {
    const [value, setValue] = useState(initial);
    return (
      <DateField
        label="Premier jour"
        value={value}
        onChange={(v) => {
          setValue(v);
          onValue(v);
        }}
      />
    );
  }

  it("date enregistrée (AAAA-MM-JJ) affichée au format suisse ; aide avec exemple ; clavier numérique", () => {
    render(<Harness initial="2026-08-24" onValue={() => undefined} />);
    const field = screen.getByRole("textbox", { name: "Premier jour" });
    expect(field).toHaveValue("24.08.2026");
    expect(field).toHaveAttribute("placeholder", "JJ.MM.AAAA");
    expect(field).toHaveAttribute("inputmode", "decimal");
    expect(field).not.toHaveAttribute("type", "date");
    expect(field).toHaveAccessibleDescription("Format JJ.MM.AAAA, par exemple 24.08.2026");
  });

  it("saisie jour d'abord : texte gardé pendant la frappe, puis date AAAA-MM-JJ (5 mars, pas 3 mai)", async () => {
    const values: string[] = [];
    render(<Harness onValue={(v) => values.push(v)} />);
    const field = screen.getByRole("textbox", { name: "Premier jour" });
    await userEvent.type(field, "05.03.2027");
    expect(values.at(-2)).toBe("05.03.202");
    expect(values.at(-1)).toBe("2027-03-05");
    expect(field).toHaveValue("05.03.2027");
  });

  it("date impossible : texte gardé (refusé ensuite par le formulaire) ; erreur annoncée ; sans aide", () => {
    const { rerender } = render(<DateField label="Fin" value="31.02.2027" error="Date invalide" hint={false} onChange={() => undefined} />);
    expect(screen.getByRole("textbox", { name: "Fin" })).toHaveValue("31.02.2027");
    expect(screen.getByRole("textbox", { name: "Fin" })).toHaveAccessibleDescription("Date invalide");
    rerender(<DateField label="Fin" value="" hint="Aide" onChange={() => undefined} />);
    expect(screen.getByRole("textbox", { name: "Fin" })).toHaveAccessibleDescription("Aide");
  });
});

describe("TimeField (24 heures, « 8h15 »)", () => {
  function Controlled({ initial = "", onValue }: { initial?: string; onValue?: (v: string) => void }) {
    const [value, setValue] = useState(initial);
    return (
      <>
        <TimeField label="Début" value={value} onChange={(v) => { setValue(v); onValue?.(v); }} />
        <button type="button" onClick={() => setValue("13:30")}>extérieur</button>
      </>
    );
  }

  it("heure enregistrée affichée « 8h15 » ; aide par défaut ; jamais de AM/PM", () => {
    render(<Controlled initial="08:15" />);
    const input = screen.getByRole("textbox", { name: "Début" });
    expect(input).toHaveValue("8h15");
    expect(input).toHaveAccessibleDescription("Sur 24 heures, par exemple 8h15 ou 13h30");
    expect(input).toHaveAttribute("placeholder", "8h15");
  });

  it("le texte n'est jamais reformaté pendant la frappe (« 101 » puis « 1015 ») ; reformaté en quittant le champ", async () => {
    const values: string[] = [];
    render(<Controlled onValue={(v) => values.push(v)} />);
    const input = screen.getByRole("textbox", { name: "Début" });
    await userEvent.type(input, "1015");
    expect(input).toHaveValue("1015");
    // « 101 » se lit déjà 1h01 (valeur transmise) mais le texte reste « 101 »
    expect(values).toEqual(["1", "10", "01:01", "10:15"]);
    await userEvent.tab();
    expect(input).toHaveValue("10h15");
  });

  it("valeur changée de l'extérieur : texte repris ; heure impossible gardée telle quelle avec l'erreur", async () => {
    render(<Controlled initial="25h" />);
    const input = screen.getByRole("textbox", { name: "Début" });
    expect(input).toHaveValue("25h");
    await userEvent.click(screen.getByRole("button", { name: "extérieur" }));
    expect(input).toHaveValue("13h30");
    render(<TimeField label="Fin" value="9h" onChange={() => undefined} error="Heure impossible" hint={false} />);
    const end = screen.getByRole("textbox", { name: "Fin" });
    expect(end).toHaveAccessibleDescription("Heure impossible");
    expect(end).toHaveAttribute("aria-invalid", "true");
  });
});
