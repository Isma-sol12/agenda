/* =========================================================
   Onglet Aujourd'hui (prototype de décembre 2026)

   Le cours en cours ou le prochain en grand, puis le suivant ; les
   devoirs pour aujourd'hui et demain ; les prochaines épreuves. Toucher
   un cours, un devoir ou une épreuve ouvre sa feuille, comme dans les
   autres onglets. L'écran suit l'heure du téléphone (minuit compris).
   Les absences du prototype n'y sont pas : l'app ne sait pas encore les
   enregistrer.
   ========================================================= */
import { useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { useNow, useToday } from "../../app/clock";
import { useDatabase } from "../../app/database";
import { RescueNotice } from "../../app/RescueNotice";
import type { ReadyDatabase } from "../../db/open";
import { diffDays } from "../../domain/dates";
import type { LocalDate } from "../../domain/schemas/common";
import type { Assessment } from "../../domain/schemas/assessment";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import { localTimeOf } from "../../domain/times";
import { t } from "../../i18n";
import { Icon } from "../../ui/components/Icon";
import { ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { assessmentErrorMessage } from "../assessments/assessment-form";
import { AssessmentForm } from "../assessments/AssessmentForm";
import { HomeworkForm } from "../homework/HomeworkForm";
import { useHomeworkActions } from "../homework/useHomeworkActions";
import { CoursePanels, type CoursePanel } from "../schedule/CoursePanels";
import { BigCourse, CourseRow } from "../schedule/DayView";
import { longDate, shortDate, weekdayLabel, weekdayOf, type Moment } from "../schedule/schedule";
import { SubjectIcon } from "../schedule/SubjectIcon";
import { softColor } from "../schedule/subject-color";
import { useSchedule, type ScheduleData } from "../schedule/useSchedule";
import { subjectName } from "../subjects/subjects";
import { dueSoon, todayCourses, upcomingAssessments } from "./today";
import { TodayHomework } from "./TodayHomework";
import homeworkStyles from "../homework/Homework.module.css";
import schedule from "../schedule/Schedule.module.css";
import styles from "./Today.module.css";

/** Au-delà, le mois est écrit : « ven. 4 » ne suffit plus. */
const SAME_MONTH_DAYS = 20;

export function TodayPage() {
  const db = useDatabase();
  const today = useToday();
  if (db.status === "ready") return <TodayContent db={db} today={today} />;
  return <Frame today={today} title={t("nav.today")}>{db.status === "loading" ? <LoadingState label={t("db.opening")} /> : <RescueNotice rescue={db} />}</Frame>;
}

interface FrameProps {
  today: LocalDate;
  title: string;
  /** Prénom pas encore lu : la place du titre est gardée, sans afficher un titre qui changerait aussitôt. */
  pending?: boolean;
  /** Bouton flottant. */
  add?: ReactNode;
  children: ReactNode;
}

function Frame({ today, title, pending = false, add, children }: FrameProps) {
  return (
    <section className={schedule.page} data-look="horaire" aria-labelledby="page-title">
      <div className={schedule.head}>
        <div className={styles.topline}>
          <span>{longDate(today)}</span>
          <Link to="/settings" className={schedule.round} aria-label={t("settings.open")}><Icon name="settings" /></Link>
        </div>
        <h1 id="page-title" className={pending ? `${styles.title} ${styles.pending}` : styles.title}>{title}</h1>
      </div>
      <div className={add === undefined ? schedule.stage : `${schedule.stage} ${styles.withAdd}`}>
        <div className={styles.scroll}>{children}</div>
      </div>
      {add}
    </section>
  );
}

function TodayContent({ db, today }: { db: ReadyDatabase; today: LocalDate }) {
  const { state, retry } = useSchedule(db);
  const now = useNow();
  if (state.status === "loading") return <Frame today={today} title={t("nav.today")} pending><LoadingState label={t("common.loading")} /></Frame>;
  if (state.status === "error") return <Frame today={today} title={t("nav.today")}><ErrorState message={t("today.error.load")} onRetry={retry} /></Frame>;
  return <Today db={db} schedule={state.data} now={now} today={today} />;
}

type Panel = { kind: "course"; panel: CoursePanel } | { kind: "homework"; homework?: Homework } | { kind: "exam"; assessment?: Assessment } | undefined;

function Today({ db, schedule: scheduleData, now, today }: { db: ReadyDatabase; schedule: ScheduleData; now: Date; today: LocalDate }) {
  const { data, subjects, allTeachers } = scheduleData;
  const [panel, setPanel] = useState<Panel>();
  const { busy, toggle, saved, deleted } = useHomeworkActions(db);
  const toast = useToast();

  const moment: Moment = { date: today, time: localTimeOf(now) };
  const courses = todayCourses(scheduleData, moment);
  const [first, second] = courses.left;
  const homework = dueSoon(data, today);
  const exams = upcomingAssessments(data, today);
  const firstName = data.profile?.firstName;
  const canAdd = subjects.length > 0;
  const close = () => setPanel(undefined);
  const course = { date: today, now: moment, teachers: allTeachers, onOpen: (item: typeof courses.left[number], date: LocalDate) => setPanel({ kind: "course", panel: { kind: "detail", item, date } }) };

  function examDeleted(assessment: Assessment) {
    close();
    toast.show(t("exam.deleted"), {
      action: {
        label: t("common.undo"),
        onAction: async () => {
          try {
            await db.repositories.assessments.restore(assessment.id);
          } catch (error) {
            toast.show(assessmentErrorMessage(error));
          }
        },
      },
    });
  }

  const add = canAdd ? (
    <button type="button" className={homeworkStyles.fab} aria-label={t("homework.add")} onClick={() => setPanel({ kind: "homework" })} data-floating-action="">
      <Icon name="plus" />
    </button>
  ) : undefined;

  return (
    <>
      <Frame today={today} title={firstName === undefined ? t("nav.today") : t("today.hello", { name: firstName })} add={add}>
        {first === undefined ? <h2 className={styles.message}>{courses.message}</h2> : <BigCourse item={first} {...course} />}
        {courses.empty && <Link to="/schedule" className={styles.cta}>{t("today.fillSchedule")}</Link>}
        {second !== undefined && (
          <>
            <h2 className={schedule.groupTitle}>{t("schedule.next")}</h2>
            <ol className={schedule.courses}><CourseRow item={second} {...course} /></ol>
          </>
        )}

        <h2 className={schedule.groupTitle}>{t("today.homework")}</h2>
        {homework.length === 0 ? (
          <p className={styles.hint}>{t("today.homework.none")}</p>
        ) : (
          <ul className={schedule.courses}>
            {homework.map((item) => (
              <TodayHomework key={item.homework.id} item={item} busy={busy.has(item.homework.id)} onDone={() => void toggle(item.homework, true)} onEdit={() => setPanel({ kind: "homework", homework: item.homework })} />
            ))}
          </ul>
        )}

        <h2 className={schedule.groupTitle}>{t("today.exams")}</h2>
        {exams.length === 0 ? (
          <p className={styles.hint}>{t("today.exams.none")}</p>
        ) : (
          <ul className={schedule.courses}>
            {exams.map(({ assessment, subject }) => (
              <ExamRow key={assessment.id} assessment={assessment} subject={subject} today={today} onEdit={() => setPanel({ kind: "exam", assessment })} />
            ))}
          </ul>
        )}
        {canAdd && <button type="button" className={styles.quiet} onClick={() => setPanel({ kind: "exam" })}>{t("exam.add")}</button>}
      </Frame>

      {panel?.kind === "course" && <CoursePanels db={db} schedule={scheduleData} panel={panel.panel} now={now} today={today} onChange={(next) => setPanel(next && { kind: "course", panel: next })} />}
      {panel?.kind === "homework" && (
        <HomeworkForm
          db={db}
          data={data}
          now={now}
          {...(panel.homework === undefined ? {} : { homework: panel.homework })}
          onClose={close}
          onSaved={(item, kind) => {
            close();
            saved(item, kind);
          }}
          onDeleted={(item) => {
            close();
            deleted(item);
          }}
        />
      )}
      {panel?.kind === "exam" && (
        <AssessmentForm
          db={db}
          data={data}
          assessment={panel.assessment}
          today={today}
          onClose={close}
          onSaved={() => {
            close();
            toast.show(panel.assessment === undefined ? t("exam.added") : t("exam.updated"));
          }}
          onDeleted={examDeleted}
        />
      )}
    </>
  );
}

function ExamRow({ assessment, subject, today, onEdit }: { assessment: Assessment; subject: Subject; today: LocalDate; onEdit: () => void }) {
  const { date } = assessment;
  return (
    <li style={{ "--c": softColor(subject.color) } as CSSProperties}>
      <button type="button" className={schedule.course} onClick={onEdit}>
        <span className={schedule.tile} aria-hidden="true"><SubjectIcon icon={subject.icon} /></span>
        <span className={schedule.courseText}>
          <span className={schedule.srOnly}>{t("homework.editLabel")} </span>
          <b>{assessment.title ?? t("exam.untitled")}</b>{" "}
          <small>{subjectName(subject)}</small>
        </span>{" "}
        <span className={schedule.courseRoom}>
          {weekdayLabel(weekdayOf(date), "medium")} {diffDays(today, date) > SAME_MONTH_DAYS ? shortDate(date) : Number(date.slice(8, 10))}
        </span>
      </button>
    </li>
  );
}
