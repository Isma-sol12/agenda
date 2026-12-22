/* Aiguillage du premier lancement (étape 3.1) : onboarding tant que rien n'est configuré, puis l'application */
import { afterEach, describe, expect, it, vi } from "vitest";
import { StrictMode, Suspense, startTransition, useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router";
import { setLanguage } from "../../i18n";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { DatabaseProvider } from "../../app/database";
import { routes } from "../../app/router";
import type { OpenResult } from "../../db/open";
import type { LocalDate, Timestamp } from "../../domain/schemas/common";
import { completeSetup } from "./save";
import { initialAnswers, LanguageGate } from "./SetupGate";
import { loadConfiguration } from "./useConfiguration";

function renderApp(opening: Promise<OpenResult>, path = "/") {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <DatabaseProvider opening={opening}>
      <RouterProvider router={router} />
    </DatabaseProvider>,
  );
  return router;
}

const NOW = "2026-09-01T08:00:00.000Z" as Timestamp;
const d = (s: string) => s as LocalDate;

describe("aiguillage du premier lancement", () => {
  it("base vide : premier lancement en plein écran (sans onglets), puis Matières, message, stockage persistant demandé", async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal("navigator", { ...navigator, storage: { persist, persisted: () => Promise.resolve(false) } });
    const router = renderApp(Promise.resolve(await openReady(testEnv())));
    expect(await screen.findByRole("heading", { level: 1, name: "Comment t'appelles-tu ?" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Passer" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Canton" }), "other");
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Nom de l'établissement" }), "Lycée");
    await userEvent.click(screen.getByRole("radio", { name: "1re" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    fireEvent.change(screen.getByLabelText("Premier jour"), { target: { value: "24.08.2026" } });
    fireEvent.change(screen.getByLabelText("Dernier jour"), { target: { value: "25.06.2027" } });
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await userEvent.click(screen.getByRole("radio", { name: "1" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await userEvent.click(screen.getByRole("button", { name: /^Terminer/ }));

    expect(await screen.findByRole("navigation", { name: "Navigation principale" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/subjects");
    expect(screen.getByText("C'est prêt ! Tout reste modifiable dans Réglages.")).toBeInTheDocument();
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    vi.unstubAllGlobals();
  });

  it("déjà configuré : l'application directement ; Réglages accessibles depuis Matières", async () => {
    const db = await openReady(testEnv());
    await completeSetup(db, { firstName: undefined, school: { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "calvin", gradeLevel: 2 }, year: { label: "A", start: d("2026-08-24"), end: d("2027-06-25"), periods: [{ start: d("2026-08-24"), end: d("2027-06-25") }] }, subjects: [] }, NOW);
    const router = renderApp(Promise.resolve(db), "/subjects");
    // Attendre l'écran chargé (le lien est re-rendu à la fin du chargement)
    await screen.findByText("Aucune matière pour l'instant");
    await userEvent.click(await screen.findByRole("link", { name: "Réglages" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Réglages" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("ouverture de la base : un seul écran de chargement (ni l'application, ni l'accueil)", () => {
    renderApp(new Promise(() => undefined));
    expect(screen.getByText("Ouverture des données…")).toHaveAttribute("role", "status");
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("mode secours : l'application (qui explique), pas de premier lancement", async () => {
    const rescue = { status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() } as const;
    renderApp(Promise.resolve(rescue), "/subjects");
    expect(await screen.findByRole("alert")).toHaveTextContent("Tes données ne peuvent pas être ouvertes");
    expect(screen.getByRole("navigation")).toBeInTheDocument();
  });

  it("lecture impossible : message et « Réessayer »", async () => {
    const db = await openReady(testEnv());
    const get = vi.spyOn(db.repositories.profile, "get").mockRejectedValueOnce(new Error("lecture"));
    renderApp(Promise.resolve(db));
    expect(await screen.findByText("Impossible de lire ta configuration. Rien n'a été modifié.")).toBeInTheDocument();
    get.mockRestore();
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Comment t'appelles-tu ?" })).toBeInTheDocument();
  });
});

describe("langue de l'interface", () => {
  afterEach(() => setLanguage("fr"));

  const configured = async (language: "fr" | "de") => {
    const db = await openReady(testEnv());
    await completeSetup(db, { firstName: undefined, school: { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "calvin", gradeLevel: 2 }, year: { label: "A", start: d("2026-08-24"), end: d("2027-06-25"), periods: [{ start: d("2026-08-24"), end: d("2027-06-25") }] }, subjects: [] }, NOW);
    const settings = (await db.repositories.settings.get()) as NonNullable<Awaited<ReturnType<typeof db.repositories.settings.get>>>;
    await db.repositories.settings.save({ language, theme: settings.theme, ...(settings.currentYearId === undefined ? {} : { currentYearId: settings.currentYearId }) });
    return db;
  };

  it("réglage « fr » : interface en français, <html lang> « fr »", async () => {
    renderApp(Promise.resolve(await configured("fr")), "/subjects");
    expect(await screen.findByText("Aucune matière pour l'instant")).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("fr");
  });

  it("réglage « de » (valide, mais sans dictionnaire) : interface en français, <html lang> « fr »", async () => {
    renderApp(Promise.resolve(await configured("de")), "/subjects");
    expect(await screen.findByText("Aucune matière pour l'instant")).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("fr");
  });
});

describe("LanguageGate : la langue est appliquée sans effet de bord pendant le rendu", () => {
  afterEach(() => setLanguage("fr"));

  // <html lang> sert de témoin : seule setLanguage l'écrit ; « xx » est une valeur que personne d'autre ne produit
  it("appliquée avant le premier rendu du contenu, y compris en StrictMode (double rendu et double effet)", () => {
    document.documentElement.lang = "xx";
    const seen: string[] = [];
    const Probe = () => {
      seen.push(document.documentElement.lang);
      return <p>contenu</p>;
    };
    render(
      <StrictMode>
        <LanguageGate language="de">
          <Probe />
        </LanguageGate>
      </StrictMode>,
    );
    expect(screen.getByText("contenu")).toBeInTheDocument();
    expect(seen.length).toBeGreaterThan(0);
    expect([...new Set(seen)]).toEqual(["fr"]);
  });

  it("un rendu abandonné (transition suspendue, jamais validée) n'applique aucune langue", async () => {
    document.documentElement.lang = "xx";
    const never = new Promise<void>(() => undefined);
    const Hang = () => {
      throw never;
    };
    let show!: () => void;
    function Harness() {
      const [on, setOn] = useState(false);
      show = () => startTransition(() => setOn(true));
      return on ? (
        <Suspense fallback={<p>chargement</p>}>
          <LanguageGate language="fr">
            <p>contenu</p>
          </LanguageGate>
          <Hang />
        </Suspense>
      ) : null;
    }
    render(<Harness />);
    await act(async () => show());
    expect(screen.queryByText("contenu")).toBeNull();
    expect(document.documentElement.lang).toBe("xx");
  });
});

describe("configuration lue et reprise", () => {
  it("année affichée : celle des réglages, sinon la plus récente ; réponses reprises", async () => {
    const db = await openReady(testEnv());
    expect(initialAnswers(await loadConfiguration(db))).toEqual({ firstName: undefined, school: undefined, year: undefined });
    const plan = (label: string, y: number) => ({ label, start: d(`${String(y)}-08-24`), end: d(`${String(y + 1)}-06-25`), periods: [{ start: d(`${String(y)}-08-24`), end: d(`${String(y + 1)}-06-25`) }] });
    const old = await db.repositories.years.savePlan(plan("Ancienne", 2025));
    await db.repositories.years.savePlan(plan("Récente", 2026));
    expect((await loadConfiguration(db)).year?.label).toBe("Récente");
    await db.repositories.settings.save({ language: "fr", theme: "auto", currentYearId: old.year.id });
    await db.repositories.profile.save({ firstName: "Bao", cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "calvin", gradeLevel: 2 });
    const config = await loadConfiguration(db);
    expect(config.year?.label).toBe("Ancienne");
    const answers = initialAnswers(config);
    expect(answers).toMatchObject({ firstName: "Bao", school: { schoolKey: "calvin", gradeLevel: 2 }, year: { label: "Ancienne", periods: [{ id: old.periods[0]?.id }] } });
    await waitFor(() => expect(config.periods).toHaveLength(1));
  });
});
