/* =========================================================
   Navigation : routes « hash » (#/horaire…), compatibles avec
   GitHub Pages sans configuration serveur.
   ========================================================= */
import { createHashRouter } from "react-router";
import { AppShell } from "./AppShell";
import { PlaceholderPage } from "../pages/PlaceholderPage";
import { SubjectsPage } from "../features/subjects/SubjectsPage";
import { SettingsPage } from "../features/setup/SettingsPage";
import { BackupPage } from "../features/backup/BackupPage";

export const routes = [
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <PlaceholderPage titleKey="nav.today" /> },
      { path: "schedule", element: <PlaceholderPage titleKey="nav.schedule" /> },
      { path: "homework", element: <PlaceholderPage titleKey="nav.homework" /> },
      { path: "grades", element: <PlaceholderPage titleKey="nav.grades" /> },
      { path: "subjects", element: <SubjectsPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "settings/backup", element: <BackupPage /> },
      { path: "*", element: <PlaceholderPage titleKey="nav.today" /> },
    ],
  },
];

export const createRouter = () => createHashRouter(routes);
