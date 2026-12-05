/* =========================================================
   Onglet Devoirs — liste (étape 3.4.2, maquette agendo/22-devoirs.html)

   - Groupes : En retard, Aujourd'hui, Demain, Cette semaine (jusqu'au
     dimanche), Plus tard ; « Faits » du plus récent au plus ancien.
   - Filtres : statut (À faire, En retard, Faits, Tous) et matière,
     gardés dans l'adresse (#/homework?status=…&subject=…).
   - « Fait » d'un toucher sur la case, avec « Annuler » dans le message
     (l'état d'avant revient exactement).
   - La liste suit la date du téléphone (minuit compris) et se relit
     après chaque écriture, dans cet onglet ou un autre.
   - Ajouter (bouton « ＋ »), modifier (toucher un devoir) et supprimer
     (dans la feuille, avec confirmation puis « Annuler ») : étape 3.4.3.
   ========================================================= */
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useDatabase } from "../../app/database";
import { useNow, useToday } from "../../app/clock";
import { RescueNotice } from "../../app/RescueNotice";
import type { ReadyDatabase } from "../../db/open";
import type { Dataset } from "../../domain/dataset";
import { addDays, isoWeekday } from "../../domain/dates";
import type { Id, LocalDate } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import { live } from "../../services/queries/common";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Icon } from "../../ui/components/Icon";
import { EmptyState, ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { weekdayLabel } from "../schedule/schedule";
import { subjectName } from "../subjects/subjects";
import { restoreHomework, setHomeworkDone, undoDone, type DoneChange } from "./actions";
import {
  DEFAULT_FILTER,
  HOMEWORK_STATUSES,
  filterFromParams,
  filterSubjects,
  formSubjects,
  filterToParams,
  homeworkSections,
  statusCounts,
  type HomeworkFilter,
  type HomeworkStatus,
  type SectionKind,
} from "./homework";
import { homeworkErrorMessage } from "./homework-form";
import { excerpt } from "./homework-text";
import { HomeworkForm, type SavedKind } from "./HomeworkForm";
import { HomeworkRow } from "./HomeworkRow";
import { useHomework } from "./useHomework";
import styles from "./Homework.module.css";

export function HomeworkPage() {
  const db = useDatabase();
  return (
    <section aria-labelledby="page-title">
      <div className={styles.header}>
        <h1 id="page-title" className={styles.title}>{t("nav.homework")}</h1>
      </div>
      {db.status === "loading" && <LoadingState label={t("db.opening")} />}
      {db.status === "rescue" && <RescueNotice rescue={db} />}
      {db.status === "ready" && <HomeworkContent db={db} />}
    </section>
  );
}

function sectionTitle(kind: SectionKind, today: LocalDate): string {
  if (kind === "tomorrow") return t("homework.section.tomorrow", { weekday: weekdayLabel(isoWeekday(addDays(today, 1)), "long") });
  return t(`homework.section.${kind}`);
}

function HomeworkContent({ db }: { db: ReadyDatabase }) {
  const { state, retry } = useHomework(db);
  const now = useNow();
  const today = useToday();
  const [params, setParams] = useSearchParams();
  // Dernier filtre demandé, tant que l'adresse ne l'a pas encore rattrapé : React Router
  // applique l'adresse en transition (rendu différé). Deux choix rapides (statut puis
  // matière) partent ainsi du premier choix au lieu de l'effacer. Effacé dès que
  // l'adresse change (filtre appliqué, retour arrière, lien depuis une fiche de cours).
  const pending = useRef<HomeworkFilter | undefined>(undefined);
  useEffect(() => {
    pending.current = undefined;
  }, [params]);
  const [busy, setBusy] = useState<ReadonlySet<Id>>(new Set());
  // Feuille ouverte : nouveau devoir, ou modification (le devoir tel qu'il a été lu : jamais écrasé s'il change entre-temps)
  const [panel, setPanel] = useState<{ kind: "add" } | { kind: "edit"; homework: Homework }>();
  const toast = useToast();

  if (state.status === "loading") return <LoadingState label={t("homework.loading")} />;
  if (state.status === "error") return <ErrorState message={t("homework.error.load")} onRetry={retry} />;

  const data: Dataset = state.data;
  const subjects = filterSubjects(data);
  const requested = filterFromParams(params);
  // Matière inconnue (adresse ancienne, matière supprimée) : toutes les matières
  const filter: HomeworkFilter = requested.subjectId !== undefined && !subjects.some((s) => s.id === requested.subjectId) ? { status: requested.status } : requested;
  // Un choix ne change que sa partie du filtre (statut ou matière), à partir du dernier choix
  const setFilter = (change: (base: HomeworkFilter) => HomeworkFilter) => {
    const next = change(pending.current ?? filter);
    pending.current = next;
    setParams(filterToParams(next), { replace: true });
  };
  const counts = statusCounts(data, today, filter.subjectId);
  const sections = homeworkSections(data, today, filter);
  const hasHomework = live(data, "homework").length > 0;

  async function toggle(homework: Homework, done: boolean) {
    setBusy((b) => new Set(b).add(homework.id));
    let change: DoneChange;
    try {
      change = await setHomeworkDone(db, homework, done);
    } catch (error) {
      toast.show(homeworkErrorMessage(error));
      return;
    } finally {
      setBusy((b) => {
        const next = new Set(b);
        next.delete(homework.id);
        return next;
      });
    }
    toast.show(t(done ? "homework.toast.done" : "homework.toast.todo", { text: excerpt(homework.text) }), {
      action: {
        label: t("common.undo"),
        onAction: async () => {
          try {
            await undoDone(db, change);
          } catch (error) {
            toast.show(homeworkErrorMessage(error));
          }
        },
      },
    });
  }

  function saved(homework: Homework, kind: SavedKind) {
    setPanel(undefined);
    toast.show(t(kind === "added" ? "homework.toast.added" : "homework.toast.updated", { text: excerpt(homework.text) }));
  }

  function deleted(homework: Homework) {
    setPanel(undefined);
    toast.show(t("homework.toast.deleted", { text: excerpt(homework.text) }), {
      action: {
        label: t("common.undo"),
        onAction: async () => {
          try {
            await restoreHomework(db, homework.id);
          } catch (error) {
            toast.show(homeworkErrorMessage(error));
          }
        },
      },
    });
  }

  // Nouveau devoir depuis une liste filtrée sur une matière : cette matière est déjà choisie (si elle est proposée)
  const choices = formSubjects(data);
  const preset = choices.some((s) => s.id === filter.subjectId) ? filter.subjectId : undefined;
  const sheet =
    panel === undefined ? null : (
      <HomeworkForm
        db={db}
        data={data}
        now={now}
        {...(panel.kind === "edit" ? { homework: panel.homework } : preset === undefined ? {} : { subjectId: preset })}
        onClose={() => setPanel(undefined)}
        onSaved={saved}
        onDeleted={deleted}
      />
    );
  const add = () => setPanel({ kind: "add" });

  if (!hasHomework && subjects.length === 0) {
    return <EmptyState title={t("homework.noSubjects.title")} text={t("homework.noSubjects.text")} action={<Link className={styles.textLink} to="/subjects">{t("homework.noSubjects.action")}</Link>} />;
  }
  if (!hasHomework) {
    return (
      <>
        <EmptyState
          title={t("homework.empty.title")}
          text={t("homework.empty.text")}
          action={
            <div className={styles.resetRow}>
              <Button onClick={add}>{t("homework.add")}</Button>
            </div>
          }
        />
        {sheet}
      </>
    );
  }

  return (
    <>
      <div className={styles.filters}>
        <div role="group" aria-label={t("homework.filter.status")} className={styles.statusGroup}>
          {HOMEWORK_STATUSES.map((status) => (
            <StatusChip key={status} status={status} count={counts[status]} pressed={filter.status === status} onClick={() => setFilter((base) => ({ ...base, status }))} />
          ))}
        </div>
        <label className={styles.srOnly} htmlFor="homework-subject">{t("homework.filter.subject")}</label>
        <select
          id="homework-subject"
          className={filter.subjectId === undefined ? styles.select : `${styles.select} ${styles.active}`}
          value={filter.subjectId ?? ""}
          onChange={(e) => {
            const subjectId = e.target.value;
            setFilter((base) => (subjectId === "" ? { status: base.status } : { status: base.status, subjectId: subjectId as Id }));
          }}
        >
          <option value="">{t("homework.filter.allSubjects")}</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {subjectName(s)}
              {s.archivedAt !== undefined && t("homework.archivedSuffix")}
            </option>
          ))}
        </select>
      </div>

      {sections.length === 0 ? (
        <EmptyState
          title={t(`homework.emptyFilter.${filter.status}`)}
          text={filter.subjectId === undefined ? t("homework.emptyFilter.text") : t("homework.emptyFilter.subjectText")}
          action={
            filter.status === DEFAULT_FILTER.status && filter.subjectId === undefined ? undefined : (
              <div className={styles.resetRow}>
                <Button variant="secondary" onClick={() => setFilter(() => DEFAULT_FILTER)}>{t("homework.filter.reset")}</Button>
              </div>
            )
          }
        />
      ) : (
        sections.map((section) => (
          <section key={section.kind} aria-labelledby={`homework-${section.kind}`}>
            <h2 id={`homework-${section.kind}`} className={section.kind === "overdue" ? `${styles.section} ${styles.late}` : styles.section}>
              {sectionTitle(section.kind, today)}
            </h2>
            <ul className={styles.list}>
              {section.items.map((item) => (
                <HomeworkRow
                  key={item.homework.id}
                  item={item}
                  today={today}
                  busy={busy.has(item.homework.id)}
                  onToggle={(done) => void toggle(item.homework, done)}
                  onEdit={() => setPanel({ kind: "edit", homework: item.homework })}
                />
              ))}
            </ul>
          </section>
        ))
      )}
      {/* Toutes les matières archivées ou supprimées : rien à proposer pour un nouveau devoir */}
      {choices.length > 0 && (
        <>
          <div className={styles.fabSpace} />
          <button type="button" className={styles.fab} aria-label={t("homework.add")} onClick={add} data-floating-action="">
            <Icon name="plus" />
          </button>
        </>
      )}
      {sheet}
    </>
  );
}

function StatusChip({ status, count, pressed, onClick }: { status: HomeworkStatus; count: number; pressed: boolean; onClick: () => void }) {
  // Maquette : seul « En retard » montre son nombre (s'il y en a)
  const label = status === "overdue" && count > 0 ? t("homework.status.withCount", { label: t("homework.status.overdue"), count }) : t(`homework.status.${status}`);
  return (
    <button type="button" className={styles.chip} aria-pressed={pressed} onClick={onClick}>
      {label}
    </button>
  );
}
