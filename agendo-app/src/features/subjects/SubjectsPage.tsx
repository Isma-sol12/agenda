/* =========================================================
   Onglet Matières (étape 2.8, composants Néon depuis 3.0)

   Grille des matières (couleur, icône, nom) et ajout d'une matière dans
   une feuille du bas. États : ouverture de la base, mode secours,
   chargement, erreur de lecture (réessayer), liste vide, liste.
   Tout est enregistré sur l'appareil par le dépôt des matières, hors
   ligne compris ; la liste se met à jour seule après chaque écriture.
   ========================================================= */
import { useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { useDatabase } from "../../app/database";
import { RescueNotice } from "../../app/RescueNotice";
import type { ReadyDatabase } from "../../db/open";
import { loadCatalog } from "../../profiles/catalog";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { EmptyState, ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { AddSubjectForm } from "./AddSubjectForm";
import { subjectChoices, subjectName } from "./subjects";
import { useSubjects } from "./useSubjects";
import styles from "./SubjectsPage.module.css";

const SETTINGS_ICON = "⚙️";

export function SubjectsPage() {
  const db = useDatabase();
  return (
    <section aria-labelledby="page-title">
      <div className={styles.header}>
        <h1 id="page-title" className={styles.title}>{t("nav.subjects")}</h1>
        <Link to="/settings" className={styles.settingsLink} aria-label={t("settings.open")}>
          <span aria-hidden="true">{SETTINGS_ICON}</span>
        </Link>
      </div>
      {db.status === "loading" && <LoadingState label={t("db.opening")} />}
      {db.status === "rescue" && <RescueNotice rescue={db} />}
      {db.status === "ready" && <SubjectsList db={db} />}
    </section>
  );
}

function SubjectsList({ db }: { db: ReadyDatabase }) {
  const { state, add, retry } = useSubjects(db);
  const choices = useMemo(() => subjectChoices(loadCatalog()), []);
  const [adding, setAdding] = useState(false);
  const toast = useToast();

  if (state.status === "loading") return <LoadingState label={t("subjects.loading")} />;
  if (state.status === "error") return <ErrorState message={t("subjects.error.load")} onRetry={retry} />;

  const subjects = state.data;
  const openForm = () => setAdding(true);

  return (
    <>
      {subjects.length === 0 ? (
        <EmptyState title={t("subjects.emptyTitle")} text={t("subjects.emptyText")} action={<Button onClick={openForm}>{t("subjects.add")}</Button>} />
      ) : (
        <>
          <p className={styles.muted}>{t("subjects.count", { count: subjects.length })}</p>
          <ul className={styles.grid} aria-label={t("nav.subjects")}>
            {subjects.map((s) => (
              <li key={s.id} className={styles.subject} style={{ "--c": s.color } as CSSProperties}>
                <span className={styles.icon} aria-hidden="true">{s.icon}</span>
                <b className={styles.name}>{subjectName(s)}</b>
              </li>
            ))}
            <li>
              <button type="button" className={styles.addCard} onClick={openForm}>
                <span className={styles.plus} aria-hidden="true" />
                {t("subjects.add")}
              </button>
            </li>
          </ul>
        </>
      )}
      {adding && (
        <AddSubjectForm
          choices={choices}
          onSubmit={add}
          onCancel={() => setAdding(false)}
          onSaved={({ subject }) => {
            setAdding(false);
            toast.show(t("subjects.saved", { name: subjectName(subject) }));
          }}
        />
      )}
    </>
  );
}
