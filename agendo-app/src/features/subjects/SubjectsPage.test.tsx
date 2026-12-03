/* Tests de l'onglet Matières : états, ajout, erreurs, persistance (dépôts réels sur IndexedDB de test) */
import { describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { openReady, seed, testEnv } from "../../../tests/fixtures/db";
import { deleted, make } from "../../../tests/fixtures/domain";
import { DatabaseProvider } from "../../app/database";
import { RepositoryError } from "../../db/errors";
import type { OpenResult, ReadyDatabase } from "../../db/open";
import { emptyDataset } from "../../domain/dataset";
import { ToastProvider } from "../../ui/components/Toast";
import { SubjectsPage } from "./SubjectsPage";

function renderWith(opening: Promise<OpenResult>) {
  return render(
    <MemoryRouter>
      <DatabaseProvider opening={opening}>
        <ToastProvider>
          <SubjectsPage />
        </ToastProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

async function readyApp() {
  const env = testEnv();
  const app = await openReady(env);
  return { env, app };
}

const nameInput = () => screen.getByRole("textbox", { name: "Nom" });
const saveButton = () => screen.getByRole("button", { name: "Enregistrer" });

describe("onglet Matières : états", () => {
  it("pendant l'ouverture de la base", () => {
    renderWith(new Promise(() => undefined));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Matières");
    expect(screen.getByText("Ouverture des données…")).toHaveAttribute("role", "status");
  });
  it("mode secours : message clair, rien d'autre", async () => {
    const rescue = { status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() } as const;
    renderWith(Promise.resolve(rescue));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tes données ne peuvent pas être ouvertes");
    expect(screen.queryByRole("button", { name: "Ajouter une matière" })).toBeNull();
  });
  it("liste vide : explication et bouton d'ajout", async () => {
    const { app } = await readyApp();
    renderWith(Promise.resolve(app));
    expect(await screen.findByRole("heading", { name: "Aucune matière pour l'instant" })).toBeInTheDocument();
    expect(screen.getByText(/même hors ligne/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ajouter une matière" })).toBeInTheDocument();
  });
  it("liste : matières du catalogue (nom traduit) et personnelles ; archivées et supprimées cachées", async () => {
    const { app } = await readyApp();
    await seed(app.ctx.db, {
      ...emptyDataset(),
      subjects: [
        make.subject({ catalogKey: "maths", color: "#22D3EE" }),
        make.subject({ catalogKey: undefined, customName: "Robotique", icon: "💻" }),
        make.subject({ catalogKey: "latin", archivedAt: "2026-09-01T08:00:00.000Z" }),
        deleted(make.subject({ catalogKey: "grec" })),
      ],
    });
    renderWith(Promise.resolve(app));
    const list = await screen.findByRole("list", { name: "Matières" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["📐Mathématiques", "💻Robotique", "Ajouter une matière"]);
    expect(items[0]).toHaveStyle({ "--c": "#22D3EE" });
    expect(screen.getByText("2 matière(s)")).toBeInTheDocument();
  });
  it("erreur de lecture : message et « Réessayer »", async () => {
    const { app } = await readyApp();
    const list = vi.spyOn(app.repositories.subjects, "list").mockRejectedValueOnce(new Error("panne"));
    renderWith(Promise.resolve(app));
    expect(await screen.findByRole("alert")).toHaveTextContent("Les matières n'ont pas pu être lues.");
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { name: "Aucune matière pour l'instant" })).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });
});

describe("onglet Matières : ajout", () => {
  it("ajout complet : feuille du bas, validé, enregistré, affiché, confirmé ; toujours là après réouverture", async () => {
    const { app, env } = await readyApp();
    const view = renderWith(Promise.resolve(app));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter une matière" }));
    const sheet = screen.getByRole("dialog", { name: "Nouvelle matière" });
    expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(within(sheet).getByRole("form", { name: "Nouvelle matière" })).toBeInTheDocument();
    expect(nameInput()).toHaveFocus();
    await userEvent.type(nameInput(), "  Chimie   organique ");
    await userEvent.click(screen.getByRole("radio", { name: "Cyan" }));
    await userEvent.click(screen.getByRole("radio", { name: "🧪" }));
    await userEvent.click(saveButton());

    // Message temporaire (zone d'annonce toujours présente) ; la feuille est fermée
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("« Chimie organique » ajoutée."));
    expect(screen.queryByRole("dialog")).toBeNull();
    const item = within(screen.getByRole("list", { name: "Matières" })).getAllByRole("listitem")[0];
    expect(item).toHaveTextContent("🧪Chimie organique");
    expect(item).toHaveStyle({ "--c": "#22D3EE" });
    const stored = await app.repositories.subjects.list();
    expect(stored).toMatchObject([{ customName: "Chimie organique", color: "#22D3EE", icon: "🧪", countsInGeneralAverage: true, rev: 1, updatedBy: app.ctx.deviceId }]);

    // Fermer l'app et la rouvrir : la matière est toujours là
    view.unmount();
    app.close();
    renderWith(openReady(env));
    expect(await screen.findByText("Chimie organique")).toBeInTheDocument();
  });
  it("nom manquant ou trop long : message, rien n'est écrit, la saisie est gardée", async () => {
    const { app } = await readyApp();
    renderWith(Promise.resolve(app));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter une matière" }));
    await userEvent.click(saveButton());
    expect(screen.getByRole("alert")).toHaveTextContent("Donne un nom à la matière.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(nameInput()).toHaveAttribute("aria-invalid", "true");
    expect(nameInput()).toHaveAccessibleDescription(/Nom personnalisé.*Donne un nom/);
    await userEvent.type(nameInput(), "x".repeat(41));
    await userEvent.click(saveButton());
    expect(screen.getByRole("alert")).toHaveTextContent("40 caractères maximum");
    expect(nameInput()).toHaveValue("x".repeat(41));
    expect(await app.repositories.subjects.list()).toEqual([]);
  });
  it("caractère de contrôle : refusé par la validation du dépôt (Zod), rien n'est écrit", async () => {
    const { app } = await readyApp();
    renderWith(Promise.resolve(app));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter une matière" }));
    await userEvent.type(nameInput(), "Chi");
    // Une saisie au clavier ne produit pas de caractère de contrôle : on le colle
    await userEvent.click(nameInput());
    await userEvent.paste("\u0007mie");
    await userEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Ces informations ne sont pas valides : rien n'a été enregistré.");
    expect(await app.repositories.subjects.list()).toEqual([]);
  });
  it("stockage plein : message clair, saisie gardée, rien n'est écrit ; nouvel essai réussi", async () => {
    const { app } = await readyApp();
    const create = vi.spyOn(app.repositories.subjects, "create").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    renderWith(Promise.resolve(app));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter une matière" }));
    await userEvent.type(nameInput(), "Physique");
    await userEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("L'espace de stockage est plein : rien n'a été enregistré.");
    expect(nameInput()).toHaveValue("Physique");
    expect(saveButton()).toBeEnabled();
    await userEvent.click(saveButton());
    expect(await screen.findByText("Physique")).toBeInTheDocument();
    expect(create).toHaveBeenCalledTimes(2);
  });
  it("un seul enregistrement à la fois : double appui ignoré pendant l'écriture", async () => {
    const { app } = await readyApp();
    let release: () => void = () => undefined;
    const original = app.repositories.subjects.create.bind(app.repositories.subjects);
    const create = vi.spyOn(app.repositories.subjects, "create").mockImplementation(async (draft) => {
      await new Promise<void>((resolve) => (release = resolve));
      return original(draft);
    });
    renderWith(Promise.resolve(app));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter une matière" }));
    await userEvent.type(nameInput(), "Histoire");
    const form = screen.getByRole("form", { name: "Nouvelle matière" });
    await userEvent.click(saveButton());
    expect(screen.getByRole("button", { name: "Enregistrement…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Annuler" })).toBeDisabled();
    // Envoi direct du formulaire (touche Entrée) pendant l'écriture : ignoré
    act(() => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    // Échap pendant l'écriture : la feuille reste ouverte
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    release();
    expect(await screen.findByText("Histoire")).toBeInTheDocument();
    expect(create).toHaveBeenCalledTimes(1);
  });
  it("annuler : retour à la liste sans rien écrire ; ajout depuis la grille", async () => {
    const { app } = await readyApp();
    await seed(app.ctx.db, { ...emptyDataset(), subjects: [make.subject()] });
    renderWith(Promise.resolve(app));
    await userEvent.click(await screen.findByRole("button", { name: "Ajouter une matière" }));
    await userEvent.type(nameInput(), "Brouillon");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    // Le focus revient sur le bouton qui a ouvert la feuille
    expect(screen.getByRole("button", { name: "Ajouter une matière" })).toHaveFocus();
    // Échap ferme aussi la feuille, sans rien écrire
    await userEvent.click(screen.getByRole("button", { name: "Ajouter une matière" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await app.repositories.subjects.list()).toHaveLength(1);
  });
  it("mise à jour automatique : une matière ajoutée ailleurs (autre onglet, import) apparaît seule", async () => {
    const { app } = await readyApp();
    renderWith(Promise.resolve(app));
    expect(await screen.findByRole("heading", { name: "Aucune matière pour l'instant" })).toBeInTheDocument();
    await act(async () => {
      await app.repositories.subjects.create({ customName: "Grec", color: "#22D3EE", icon: "🏛️", countsInGeneralAverage: true } as never);
    });
    expect(await screen.findByText("Grec")).toBeInTheDocument();
  });
});

describe("DatabaseProvider", () => {
  it("useDatabase hors du fournisseur : erreur explicite", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<SubjectsPage />)).toThrow("useDatabase() doit être utilisé dans <DatabaseProvider>");
    spy.mockRestore();
  });
  it("démonté avant la fin de l'ouverture : rien n'est mis à jour", async () => {
    let resolve: (value: OpenResult) => void = () => undefined;
    const view = renderWith(new Promise((r) => (resolve = r)));
    view.unmount();
    const { app } = await readyApp();
    resolve(app as ReadyDatabase);
    await waitFor(() => expect(document.body.textContent).toBe(""));
  });
});
