/* Point d'entrée d'Agendo */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { createRouter } from "./app/router";
import { followSystemTheme } from "./app/theme";
import { setupServiceWorker } from "./app/pwa";
import { DatabaseProvider } from "./app/database";
import { openAgendoDatabase } from "./db/open";
import "./ui/global.css";

followSystemTheme(document.documentElement, window.matchMedia("(prefers-color-scheme: dark)"));

const root = document.getElementById("root");
if (!root) throw new Error("Élément #root introuvable");

createRoot(root).render(
  <StrictMode>
    <DatabaseProvider opening={openAgendoDatabase()}>
      <RouterProvider router={createRouter()} />
    </DatabaseProvider>
  </StrictMode>,
);

if (import.meta.env.PROD) setupServiceWorker();
