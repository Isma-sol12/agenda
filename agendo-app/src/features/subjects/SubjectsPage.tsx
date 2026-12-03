/* =========================================================
   Onglet Matières (étape 2.8, composants Néon depuis 3.0)

   Grille des matières (couleur, icône, nom) et ajout d'une matière dans
   une feuille du bas. Étape 3.3 : toucher une matière ouvre sa
   modification (nom, apparence, salle, enseignant) et son archivage
   (confirmé, rien n'est supprimé) ; les matières archivées sont
   listées à part et peuvent être réactivées. États : ouverture de la base, mode secours,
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
import type { Subject } from "../../domain/schemas/subject";
import { Button } from "../../ui/components/Button";
import { ConfirmDialog } from "../../ui/components/ConfirmDialog";
import { EmptyState, ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { AddSubjectForm } from "./AddSubjectForm";
import { archiveSubject, unarchiveSubject } from "./edit";
import { EditSubjectForm } from "./EditSubjectForm";
import { saveErrorMessage, subjectChoices, subjectName } from "./subjects";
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

type Panel = { kind: "add" } | { kind: "edit"; subject: Subject } | { kind: "archive"; subject: Subject } | undefined;

function SubjectsList({ db }: { db: ReadyDatabase }) {
  const { state, add, retry } = useSubjects(db);
  const choices = useMemo(() => subjectChoices(loadCatalog()), []);
  const [panel, setPanel] = useState<Panel>();
  const [error, setError] = useState<string>();
  const toast = useToast();

  if (state.status === "loading") return <LoadingState label={t("subjects.loading")} />;
  if (state.status === "error") return <ErrorState message={t("subjects.error.load")} onRetry={retry} />;

  const { visible: subjects, archived, teachers } = state.data;
  const openForm = () => setPanel({ kind: "add" });
  const close = () => setPanel(undefined);

  async function archive(subject: Subject) {
    try {
      await archiveSubject(db, subject);
    } catch (e) {
      close();
      setError(saveErrorMessage(e));
      return;
    }
    close();
    setError(undefined);
    toast.show(t("subjects.archive.done", { name: subjectName(subject) }), {
      action: {
        label: t("common.undo"),
        onAction: async () => {
          // L'archivage vient d'augmenter la révision : on relit la matière avant de la réactiver
          const fresh = await db.repositories.subjects.get(subject.id);
          await unarchive(fresh ?? subject);
        },
      },
    });
  }

  async function unarchive(subject: Subject) {
    try {
      await unarchiveSubject(db, subject);
      setError(undefined);
      toast.show(t("subjects.unarchive.done", { name: subjectName(subject) }));
    } catch (e) {
      setError(saveErrorMessage(e));
    }
  }

  return (
    <>
      {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
      {subjects.length === 0 ? (
        <EmptyState title={t("subjects.emptyTitle")} text={t("subjects.emptyText")} action={<Button onClick={openForm}>{t("subjects.add")}</Button>} />
      ) : (
        <>
          <p className={styles.muted}>{t("subjects.count", { count: subjects.length })}</p>
          <ul className={styles.grid} aria-label={t("nav.subjects")}>
            {subjects.map((s) => (
              <li key={s.id} className={styles.subject} style={{ "--c": s.color } as CSSProperties}>
                <button type="button" className={styles.subjectButton} onClick={() => setPanel({ kind: "edit", subject: s })} aria-label={t("subjects.edit", { name: subjectName(s) })}>
                  <span className={styles.icon} aria-hidden="true">{s.icon}</span>
                  <b className={styles.name}>{subjectName(s)}</b>
                </button>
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
      {archived.length > 0 && (
        <section className={styles.archived} aria-labelledby="archived-title">
          <h2 id="archived-title" className={styles.label}>{t("subjects.archived.title", { count: archived.length })}</h2>
          <p className={styles.muted}>{t("subjects.archived.text")}</p>
          <ul className={styles.archivedList}>
            {archived.map((s) => (
              <li key={s.id} className={styles.archivedItem}>
                <span aria-hidden="true">{s.icon}</span>
                <b className={styles.archivedName}>{subjectName(s)}</b>
                <Button variant="secondary" onClick={() => void unarchive(s)} aria-label={t("subjects.unarchive", { name: subjectName(s) })}>{t("subjects.unarchiveShort")}</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {panel?.kind === "add" && (
        <AddSubjectForm
          choices={choices}
          onSubmit={add}
          onCancel={close}
          onSaved={({ subject }) => {
            close();
            toast.show(t("subjects.saved", { name: subjectName(subject) }));
          }}
        />
      )}
      {panel?.kind === "edit" && (
        <EditSubjectForm
          db={db}
          subject={panel.subject}
          teachers={teachers}
          choices={choices}
          onClose={close}
          onSaved={(subject) => {
            close();
            toast.show(t("subjects.updated", { name: subjectName(subject) }));
          }}
          onArchive={() => setPanel({ kind: "archive", subject: panel.subject })}
        />
      )}
      {panel?.kind === "archive" && (
        <ConfirmDialog
          open
          danger
          title={t("subjects.archive.title", { name: subjectName(panel.subject) })}
          message={t("subjects.archive.text")}
          confirmLabel={t("subjects.archive.confirm")}
          busyLabel={t("subjects.archive.busy")}
          onConfirm={() => archive(panel.subject)}
          onCancel={close}
        />
      )}
    </>
  );
}
