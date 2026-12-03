import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router";
import { routes } from "./router";

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe("Coquille de l'app", () => {
  it("affiche les 5 onglets dans une navigation accessible", () => {
    renderAt("/");
    const nav = screen.getByRole("navigation", { name: "Navigation principale" });
    const links = nav.querySelectorAll("a");
    expect([...links].map((a) => a.textContent)).toEqual(["Aujourd'hui", "Horaire", "Devoirs", "Moyennes", "Matières"]);
  });

  it("marque l'onglet actif pour les lecteurs d'écran", () => {
    renderAt("/grades");
    expect(screen.getByRole("link", { name: "Moyennes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Moyennes");
  });

  it("change d'écran quand on touche un onglet", async () => {
    renderAt("/");
    await userEvent.click(screen.getByRole("link", { name: "Horaire" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Horaire");
  });

  it("revient sur Aujourd'hui pour une adresse inconnue", () => {
    renderAt("/nimporte-quoi");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Aujourd'hui");
  });
});

describe("Routeur de l'app (mode hash)", () => {
  it("crée un routeur qui affiche Aujourd'hui à l'adresse de départ", async () => {
    const { createRouter } = await import("./router");
    window.location.hash = "";
    render(<RouterProvider router={createRouter()} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Aujourd'hui");
  });

  it("zone de messages commune à tous les onglets (annonces aux lecteurs d'écran)", () => {
    renderAt("/homework");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
