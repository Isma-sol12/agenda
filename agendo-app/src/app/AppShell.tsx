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

const TABS: TabItem[] = [
  { to: "/", label: t("nav.today"), icon: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> },
  { to: "/schedule", label: t("nav.schedule"), icon: <><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M3 9h18M8 2v4M16 2v4" /></> },
  { to: "/homework", label: t("nav.homework"), icon: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></> },
  { to: "/grades", label: t("nav.grades"), icon: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
  { to: "/subjects", label: t("nav.subjects"), icon: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></> },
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
