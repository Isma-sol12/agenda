/* Composants Néon simples : bouton, carte, titre de section, champ, états */
import { describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { Button } from "./Button";
import { TabBar } from "./TabBar";
import { Card } from "./Card";
import { SectionHeader } from "./SectionHeader";
import { TextField } from "./TextField";
import { EmptyState, ErrorState, LoadingState } from "./States";

describe("Button", () => {
  it("type « button » par défaut (jamais d'envoi de formulaire involontaire), variantes, ref", async () => {
    const ref = createRef<HTMLButtonElement>();
    const click = vi.fn();
    render(<Button ref={ref} onClick={click}>OK</Button>);
    const button = screen.getByRole("button", { name: "OK" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toMatch(/primary/);
    expect(ref.current).toBe(button);
    await userEvent.click(button);
    expect(click).toHaveBeenCalledTimes(1);
  });
  it("occupé : désactivé, annoncé, texte remplacé ; sans busyLabel le texte reste", async () => {
    const click = vi.fn();
    const { rerender } = render(<Button variant="danger" block busy busyLabel="Archivage…" onClick={click}>Archiver</Button>);
    const button = screen.getByRole("button", { name: "Archivage…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button.className).toMatch(/danger/);
    expect(button.className).toMatch(/block/);
    await userEvent.click(button);
    expect(click).not.toHaveBeenCalled();
    rerender(<Button variant="ghost" busy>Archiver</Button>);
    expect(screen.getByRole("button", { name: "Archiver" })).toBeDisabled();
    rerender(<Button variant="secondary" type="submit" disabled className="x">Archiver</Button>);
    const plain = screen.getByRole("button", { name: "Archiver" });
    expect(plain).toHaveAttribute("type", "submit");
    expect(plain).not.toHaveAttribute("aria-busy");
    expect(plain.className).toMatch(/secondary.* x$/);
  });
});

describe("Card", () => {
  it("carte simple ; carte teintée par la couleur d'une matière (--c)", () => {
    const { rerender } = render(<Card data-testid="c" style={{ marginTop: 4 }}>Contenu</Card>);
    expect(screen.getByTestId("c")).toHaveTextContent("Contenu");
    expect(screen.getByTestId("c").style.getPropertyValue("--c")).toBe("");
    rerender(<Card data-testid="c" accent="#22D3EE" className="x">Contenu</Card>);
    expect(screen.getByTestId("c")).toHaveStyle({ "--c": "#22D3EE" });
    expect(screen.getByTestId("c").className).toMatch(/accent\w* x$/);
  });
});

describe("SectionHeader", () => {
  it("titre de niveau 2, ton « danger », action", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<SectionHeader title="À faire" id="s" />);
    expect(screen.getByRole("heading", { level: 2, name: "À faire" })).toHaveAttribute("id", "s");
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<SectionHeader title="En retard" tone="danger" action={{ label: "Tout voir", onClick }} />);
    expect(screen.getByRole("heading", { name: "En retard" }).className).toMatch(/danger/);
    await userEvent.click(screen.getByRole("button", { name: "Tout voir" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("TextField", () => {
  it("étiquette reliée, aide et erreur annoncées, champ marqué invalide", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<TextField label="Nom" hint="40 caractères" value="" onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "Nom" });
    expect(input.tagName).toBe("INPUT");
    expect(input).toHaveAccessibleDescription("40 caractères");
    expect(input).toHaveAttribute("aria-invalid", "false");
    await userEvent.type(input, "a");
    expect(onChange).toHaveBeenCalled();
    rerender(<TextField label="Nom" hint="40 caractères" error="Donne un nom." value="" onChange={onChange} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Donne un nom.");
    expect(input).toHaveAccessibleDescription("40 caractères Donne un nom.");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });
  it("sans aide ni erreur : aucune description ; zone de texte (multiline)", () => {
    const { rerender } = render(<TextField label="Salle" className="x" />);
    expect(screen.getByRole("textbox", { name: "Salle" })).not.toHaveAttribute("aria-describedby");
    expect(screen.getByRole("textbox").className).toMatch(/ x$/);
    rerender(<TextField label="À faire" multiline rows={3} defaultValue="Série 3" />);
    const area = screen.getByRole("textbox", { name: "À faire" });
    expect(area.tagName).toBe("TEXTAREA");
    expect(area).toHaveValue("Série 3");
    expect(area).not.toHaveAttribute("multiline");
  });
});

describe("États", () => {
  it("chargement (status), vide (titre, texte, action), erreur (alert, réessayer)", async () => {
    const retry = vi.fn();
    render(
      <>
        <LoadingState label="Chargement…" />
        <EmptyState title="Rien" text="Ajoute un devoir." action={<button type="button">Ajouter</button>} />
        <ErrorState message="Lecture impossible." onRetry={retry} />
      </>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Chargement…");
    expect(screen.getByRole("heading", { level: 2, name: "Rien" })).toBeInTheDocument();
    expect(screen.getByText("Ajoute un devoir.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Lecture impossible.");
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
  it("erreur sans « Réessayer » ; libellé personnalisé ; vide sans action", () => {
    const { rerender } = render(<ErrorState message="Panne." />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<ErrorState message="Panne." onRetry={() => undefined} retryLabel="Relire" />);
    expect(screen.getByRole("button", { name: "Relire" })).toBeInTheDocument();
    rerender(<EmptyState title="Rien" text="—" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("TabBar : pastille", () => {
  const icon = <path d="M0 0" />;
  const renderBar = (count: number) =>
    render(
      <MemoryRouter>
        <TabBar ariaLabel="Navigation" items={[{ to: "/homework", label: "Devoirs", icon, badge: { count, label: `${String(count)} à rendre` } }, { to: "/", label: "Accueil", icon }]} />
      </MemoryRouter>,
    );
  it("nombre visible, phrase complète lue avec le nom de l'onglet", () => {
    renderBar(3);
    const link = screen.getByRole("link", { name: "Devoirs 3 à rendre" });
    expect(link).toHaveTextContent("3");
    expect(screen.getByRole("link", { name: "Accueil" })).toBeInTheDocument();
  });
  it("au-delà de 99 : « 99+ » affiché, nombre exact lu", () => {
    renderBar(120);
    expect(screen.getByRole("link", { name: "Devoirs 120 à rendre" })).toHaveTextContent("99+");
  });
  it("0 : aucune pastille", () => {
    renderBar(0);
    expect(screen.getByRole("link", { name: "Devoirs" }).textContent).toBe("Devoirs");
  });
});
