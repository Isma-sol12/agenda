/* Feuille du bas et confirmation : accessibilité, focus, fermeture, action en cours */
import { describe, expect, it, vi } from "vitest";
import { useRef, useState } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Sheet } from "./Sheet";
import { ConfirmDialog } from "./ConfirmDialog";

function Harness({ dismissible = true, withFields = true, initial = false }: { dismissible?: boolean; withFields?: boolean; initial?: boolean }) {
  const [open, setOpen] = useState(false);
  const second = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Ouvrir</button>
      <p>Arrière-plan</p>
      <Sheet open={open} title="Nouveau devoir" onClose={() => setOpen(false)} dismissible={dismissible} {...(initial ? { initialFocus: second } : {})}>
        {withFields && (
          <>
            <button type="button">Premier</button>
            <button type="button" ref={second}>Second</button>
            <button type="button">Dernier</button>
          </>
        )}
      </Sheet>
    </>
  );
}

describe("Sheet", () => {
  it("fermée : rien n'est rendu", () => {
    render(<Harness />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("avec pictogramme : bouton « Fermer » dans l'en-tête, désactivé pendant un enregistrement", async () => {
    const onClose = vi.fn();
    const sheet = (dismissible: boolean) => <Sheet open title="Maths" icon={<i data-testid="icon" />} onClose={onClose} dismissible={dismissible}>Contenu</Sheet>;
    const { rerender } = render(sheet(false));
    expect(screen.getByRole("dialog", { name: "Maths" })).toContainElement(screen.getByTestId("icon"));
    expect(screen.getByRole("button", { name: "Fermer" })).toBeDisabled();
    rerender(sheet(true));
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("ouverte : dialogue modal titré, focus dedans, arrière-plan inerte et figé ; fermée : tout est rendu", async () => {
    const { container } = render(<Harness />);
    const opener = screen.getByRole("button", { name: "Ouvrir" });
    await userEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Nouveau devoir" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: "Premier" })).toHaveFocus();
    expect(container).toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("hidden");

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(container).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("");
    expect(opener).toHaveFocus();
  });
  it("Tab et Maj+Tab restent dans la feuille", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Dernier" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Premier" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Second" })).toHaveFocus();
    await userEvent.keyboard("a");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  it("toucher le voile ferme ; non fermable pendant un enregistrement (Échap et voile ignorés)", async () => {
    const { unmount } = render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    await userEvent.click(document.querySelector("[aria-hidden='true'][class*='scrim']") as Element);
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();

    render(<Harness dismissible={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(document.querySelector("[class*='scrim']") as Element);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  it("focus initial choisi ; sans élément focalisable : la feuille elle-même, Tab bloqué", async () => {
    const { unmount } = render(<Harness initial />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    expect(screen.getByRole("button", { name: "Second" })).toHaveFocus();
    unmount();

    render(<Harness withFields={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    expect(screen.getByRole("dialog")).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("dialog")).toHaveFocus();
  });
  it("l'élément d'ouverture a disparu : pas d'erreur à la fermeture", () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    const { rerender } = render(<Sheet open title="T" onClose={() => undefined}><p>x</p></Sheet>);
    button.remove();
    rerender(<Sheet open={false} title="T" onClose={() => undefined}><p>x</p></Sheet>);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("ConfirmDialog", () => {
  function setup(onConfirm: () => Promise<void> | void, danger = true) {
    const onCancel = vi.fn();
    render(
      <ConfirmDialog open title="Archiver « Latin » ?" message="Ses notes restent enregistrées." confirmLabel="Archiver" busyLabel="Archivage…" danger={danger} onConfirm={onConfirm} onCancel={onCancel} />,
    );
    return { onCancel };
  }
  it("alertdialog décrit par le message ; focus sur « Annuler » (jamais sur l'action destructive)", async () => {
    const { onCancel } = setup(vi.fn());
    const dialog = screen.getByRole("alertdialog", { name: "Archiver « Latin » ?" });
    expect(dialog).toHaveAccessibleDescription("Ses notes restent enregistrées.");
    expect(screen.getByRole("button", { name: "Annuler" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Archiver" }).className).toMatch(/danger/);
    await userEvent.keyboard("{Enter}");
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
  it("pendant l'action : boutons désactivés, Échap ignoré ; ensuite de nouveau utilisable", async () => {
    let finish: () => void = () => undefined;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const { onCancel } = setup(onConfirm, false);
    expect(screen.getByRole("button", { name: "Archiver" }).className).toMatch(/primary/);
    await userEvent.click(screen.getByRole("button", { name: "Archiver" }));
    expect(screen.getByRole("button", { name: "Archivage…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Annuler" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(screen.getByRole("button", { name: "Archiver" })).toBeEnabled();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
  it("action en échec : les boutons redeviennent utilisables (l'appelant affiche l'erreur)", async () => {
    const onConfirm = vi.fn(() => Promise.reject(new Error("plein")));
    setup(onConfirm);
    await userEvent.click(screen.getByRole("button", { name: "Archiver" }));
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Archiver" })).toBeEnabled());
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});
