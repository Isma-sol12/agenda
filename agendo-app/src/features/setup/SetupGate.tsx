/* =========================================================
   Aiguillage du premier lancement (étape 3.1)

   Base prête et configuration non terminée → écran de premier lancement,
   en plein écran (sans barre d'onglets). Sinon → l'application.
   Pendant l'ouverture de la base et la lecture de la configuration : un
   seul écran de chargement (jamais l'application puis l'accueil).
   En mode secours, l'application est affichée telle quelle : chaque
   écran l'explique (aucune écriture possible, donc aucune configuration).
   Une configuration interrompue reprend les réponses déjà enregistrées.
   À la fin, le stockage persistant est demandé au navigateur.
   ========================================================= */
import { useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useDatabase } from "../../app/database";
import type { ReadyDatabase } from "../../db/open";
import { loadCatalog } from "../../profiles/catalog";
import { requestPersistentStorage } from "../../services/storage-health";
import { t } from "../../i18n";
import { ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { Onboarding } from "./Onboarding";
import { schoolValuesOf, yearValuesOf } from "./setup";
import { isConfigured, useConfiguration, type Configuration } from "./useConfiguration";
import styles from "./Setup.module.css";

export function SetupGate({ children }: { children: ReactNode }) {
  const db = useDatabase();
  if (db.status === "loading") return <Opening />;
  if (db.status === "rescue") return children;
  return <ReadyGate db={db}>{children}</ReadyGate>;
}

function Opening() {
  return (
    <div className={styles.gate}>
      <LoadingState label={t("db.opening")} />
    </div>
  );
}

/** Réponses déjà enregistrées, reprises par le premier lancement. */
export function initialAnswers(config: Configuration) {
  const { profile, year, periods } = config;
  return {
    firstName: profile?.firstName,
    school: profile === undefined ? undefined : schoolValuesOf(profile),
    year: year === undefined ? undefined : yearValuesOf(year, periods),
  };
}

function ReadyGate({ db, children }: { db: ReadyDatabase; children: ReactNode }) {
  const { state, retry } = useConfiguration(db);
  const catalog = useMemo(() => loadCatalog(), []);
  const navigate = useNavigate();
  const toast = useToast();

  if (state.status === "loading") return <Opening />;
  if (state.status === "error") {
    return (
      <div className={styles.gate}>
        <ErrorState message={t("setup.error.load")} onRetry={retry} />
      </div>
    );
  }
  if (isConfigured(state.data)) return children;
  return (
    <Onboarding
      db={db}
      catalog={catalog}
      existingSubjects={state.data.subjects}
      initial={initialAnswers(state.data)}
      onDone={() => {
        // Les premières données existent : demander que le navigateur ne les efface pas de lui-même
        // (sans effet si refusé ou non pris en charge ; l'export reste la vraie protection)
        void requestPersistentStorage();
        toast.show(t("setup.done"));
        void navigate("/subjects");
      }}
    />
  );
}
