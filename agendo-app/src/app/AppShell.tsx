/* Coquille : contenu de la page active + barre d'onglets, horloge et messages partagés */
import { Outlet } from "react-router";
import { TabBar, type TabItem } from "../ui/components/TabBar";
import { useHomeworkBadge } from "../features/homework/useHomeworkBadge";
import { ToastProvider } from "../ui/components/Toast";
import { t } from "../i18n";
import { SetupGate } from "../features/setup/SetupGate";
import { BackupReminder } from "../features/backup/BackupReminder";
import { ClockProvider } from "./clock";
import styles from "./AppShell.module.css";

/** Dessins : Lucide (https://lucide.dev), licence ISC, © Lucide Contributors. */
const TABS: TabItem[] = [
  { to: "/", label: t("nav.today"), icon: <><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></> },
  { to: "/schedule", label: t("nav.schedule"), icon: <><path d="M8 2v4" /><path d="M16 2v4" /><rect width="18" height="18" x="3" y="4" rx="2" /><path d="M3 10h18" /><path d="M8 14h.01" /><path d="M12 14h.01" /><path d="M16 14h.01" /><path d="M8 18h.01" /><path d="M12 18h.01" /><path d="M16 18h.01" /></> },
  { to: "/homework", label: t("nav.homework"), icon: <><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></> },
  { to: "/grades", label: t("nav.grades"), icon: <><path d="M5 21v-6" /><path d="M12 21V3" /><path d="M19 21V9" /></> },
  { to: "/subjects", label: t("nav.subjects"), icon: <><path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z" /><rect x="3" y="14" width="7" height="7" rx="1" /><circle cx="17.5" cy="17.5" r="3.5" /></> },
];

/** Barre d'onglets ; pastille des Devoirs : à rendre aujourd'hui ou en retard (étape 3.4). */
function NavBar() {
  const count = useHomeworkBadge();
  const items = TABS.map((tab) => (tab.to === "/homework" ? { ...tab, badge: { count, label: t("nav.homeworkBadge", { count }) } } : tab));
  return <TabBar items={items} ariaLabel={t("nav.label")} />;
}

/** Coquille : une horloge et une zone de messages communes à tous les onglets (lot 3.0) ; premier lancement d'abord (3.1) ; rappel d'export (3.2) ; pastille des Devoirs (3.4). */
export function AppShell() {
  return (
    <ClockProvider>
      <ToastProvider>
        <SetupGate>
          <div className={styles.shell}>
            <main className={styles.main}>
              <BackupReminder />
              <Outlet />
            </main>
            <NavBar />
          </div>
        </SetupGate>
      </ToastProvider>
    </ClockProvider>
  );
}
