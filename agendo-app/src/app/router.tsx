/* =========================================================
   Navigation : routes « hash » (#/horaire…), compatibles avec
   GitHub Pages sans configuration serveur.
   ========================================================= */
import { createHashRouter } from "react-router-dom";
import { AppShell } from "./AppShell";
import { PlaceholderPage } from "../pages/PlaceholderPage";

export const routes = [
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <PlaceholderPage titleKey="nav.today" /> },
      { path: "schedule", element: <PlaceholderPage titleKey="nav.schedule" /> },
      { path: "homework", element: <PlaceholderPage titleKey="nav.homework" /> },
      { path: "grades", element: <PlaceholderPage titleKey="nav.grades" /> },
      { path: "subjects", element: <PlaceholderPage titleKey="nav.subjects" /> },
      { path: "*", element: <PlaceholderPage titleKey="nav.today" /> },
    ],
  },
];

/* Options déjà actives pour préparer React Router v7 */
export const routerFuture = { v7_relativeSplatPath: true, v7_startTransition: true, v7_fetcherPersist: true, v7_normalizeFormMethod: true, v7_partialHydration: true, v7_skipActionErrorRevalidation: true } as const;

export const createRouter = () => createHashRouter(routes, { future: routerFuture });
