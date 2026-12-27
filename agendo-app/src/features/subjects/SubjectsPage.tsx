/* =========================================================
   Onglet Matières (étape 2.8, version minimale)

   Grille des matières (couleur, icône, nom) et ajout d'une matière.
   États : ouverture de la base, mode secours, chargement, erreur de
   lecture (réessayer), liste vide, liste. Tout est enregistré sur
   l'appareil par le dépôt des matières, hors ligne compris.
   ========================================================= */
import { useMemo, useState, type CSSProperties } from "react";
import { useDatabase } from "../../app/database";
import { RescueNotice } from "../../app/RescueNotice";
import type { Repositories } from "../../db/repositories";
import { loadCatalog } from "../../profiles/catalog";
import { t } from "../../i18n";
import { AddSubjectForm } from "./AddSubjectForm";
import { subjectChoices, subjectName } from "./subjects";
import { useSubjects } from "./useSubjects";
import styles from "./SubjectsPage.module.css";

export function SubjectsPage() {
  const db = useDatabase();
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className={styles.title}>{t("nav.subjects")}</h1>
      {db.status === "loading" && <p className={styles.muted} role="status">{t("db.opening")}</p>}
      {db.status === "rescue" && <RescueNotice rescue={db} />}
      {db.status === "ready" && <SubjectsList repositories={db.repositories} />}
    </section>
  );
}

function SubjectsList({ repositories }: { repositories: Pick<Repositories, "subjects"> }) {
  const { state, add, retry } = useSubjects(repositories);
  const choices = useMemo(() => subjectChoices(loadCatalog()), []);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string>();

  if (state.status === "loading") return <p className={styles.muted} role="status">{t("subjects.loading")}</p>;
  if (state.status === "error") {
    return (
      <div className={styles.card} role="alert">
        <p>{t("subjects.error.load")}</p>
        <button type="button" className={styles.primary} onClick={retry}>{t("subjects.retry")}</button>
      </div>
    );
  }

  const openForm = () => {
    setMessage(undefined);
    setAdding(true);
  };

  return (
    <>
      <p className={styles.status} role="status">{message}</p>
      {adding ? (
        <AddSubjectForm
          choices={choices}
          onSubmit={add}
          onCancel={() => setAdding(false)}
          onSaved={({ subject }) => {
            setAdding(false);
            setMessage(t("subjects.saved", { name: subjectName(subject) }));
          }}
        />
      ) : state.subjects.length === 0 ? (
        <div className={styles.empty}>
          <h2 className={styles.emptyTitle}>{t("subjects.emptyTitle")}</h2>
          <p>{t("subjects.emptyText")}</p>
          <button type="button" className={styles.primary} onClick={openForm}>{t("subjects.add")}</button>
        </div>
      ) : (
        <>
          <p className={styles.muted}>{t("subjects.count", { count: state.subjects.length })}</p>
          <ul className={styles.grid} aria-label={t("nav.subjects")}>
            {state.subjects.map((s) => (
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
    </>
  );
}
