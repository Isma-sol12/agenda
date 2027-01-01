/* =========================================================
   Navigation : routes « hash » (#/horaire…), compatibles avec
   GitHub Pages sans configuration serveur.
   ========================================================= */
import { createHashRouter } from "react-router";
import { AppShell } from "./AppShell";
import { PlaceholderPage } from "../pages/PlaceholderPage";
import { HomeworkPage } from "../features/homework/HomeworkPage";
import { SubjectsPage } from "../features/subjects/SubjectsPage";
import { SettingsPage } from "../features/setup/SettingsPage";
import { BackupPage } from "../features/backup/BackupPage";
import { SchedulePage } from "../features/schedule/SchedulePage";
import { TodayPage } from "../features/today/TodayPage";
import { ScheduleSettingsPage } from "../features/schedule/ScheduleSettingsPage";

export const routes = [
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <TodayPage /> },
      { path: "schedule", element: <SchedulePage /> },
      { path: "schedule/settings", element: <ScheduleSettingsPage /> },
      { path: "homework", element: <HomeworkPage /> },
      { path: "grades", element: <PlaceholderPage titleKey="nav.grades" /> },
      { path: "subjects", element: <SubjectsPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "settings/backup", element: <BackupPage /> },
      { path: "*", element: <TodayPage /> },
    ],
  },
];

export const createRouter = () => createHashRouter(routes);
