import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router";
import { routes } from "./router";
import { DatabaseProvider } from "./database";
import type { OpenResult } from "../db/open";
import { openReady, testEnv } from "../../tests/fixtures/db";
import { fillSchoolYear } from "../../tests/fixtures/school-year";
import type { LocalDate } from "../domain/schemas/common";
import { addHomework } from "../features/homework/actions";

/** Mode secours : l'application est affichée telle quelle (l'aiguillage du premier lancement est testé à part). */
const opening = Promise.resolve<OpenResult>({ status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() });

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <DatabaseProvider opening={opening}>
      <RouterProvider router={router} />
    </DatabaseProvider>,
  );
  return router;
}

describe("Coquille de l'app", () => {
  it("affiche les 5 onglets dans une navigation accessible", async () => {
    renderAt("/");
    const nav = await screen.findByRole("navigation", { name: "Navigation principale" });
    const links = nav.querySelectorAll("a");
    expect([...links].map((a) => a.textContent)).toEqual(["Aujourd'hui", "Horaire", "Devoirs", "Moyennes", "Matières"]);
  });

  it("marque l'onglet actif pour les lecteurs d'écran", async () => {
    renderAt("/grades");
    expect(await screen.findByRole("link", { name: "Moyennes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Moyennes");
  });

  it("change d'écran quand on touche un onglet", async () => {
    renderAt("/");
    await userEvent.click(await screen.findByRole("link", { name: "Horaire" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Horaire");
  });

  it("revient sur Aujourd'hui pour une adresse inconnue", async () => {
    renderAt("/nimporte-quoi");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Aujourd'hui");
  });
});

describe("Routeur de l'app (mode hash)", () => {
  it("crée un routeur qui affiche Aujourd'hui à l'adresse de départ", async () => {
    const { createRouter } = await import("./router");
    window.location.hash = "";
    render(
      <DatabaseProvider opening={opening}>
        <RouterProvider router={createRouter()} />
      </DatabaseProvider>,
    );
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Aujourd'hui");
  });

  it("zone de messages commune à tous les onglets (annonces aux lecteurs d'écran)", async () => {
    renderAt("/homework");
    await screen.findByRole("navigation");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("Pastille de l'onglet Devoirs (étape 3.4)", () => {
  it("devoirs non terminés en retard ou pour aujourd'hui : nombre visible et phrase lue ; rien sur les autres onglets", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 3, 10, 0));
    try {
      const db = await openReady(testEnv());
      const ids = await fillSchoolYear(db);
      for (const [dueDate, subjectId] of [["2026-12-01", ids.maths.id], ["2026-12-03", ids.french.id]] as const) {
        await addHomework(db, { subjectId, text: "À faire", dueDate: dueDate as LocalDate, priority: 2 });
      }
      const router = createMemoryRouter(routes, { initialEntries: ["/homework"] });
      render(
        <DatabaseProvider opening={Promise.resolve(db)}>
          <RouterProvider router={router} />
        </DatabaseProvider>,
      );
      const link = await screen.findByRole("link", { name: "Devoirs 2 à rendre aujourd'hui ou en retard" });
      expect(link).toHaveTextContent("2");
      expect(screen.getByRole("link", { name: "Horaire" }).textContent).toBe("Horaire");
    } finally {
      vi.useRealTimers();
    }
  });
});
