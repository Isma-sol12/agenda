/* =========================================================
   Modifier et archiver une matière (étape 3.3)

   - Nom : une matière du catalogue garde son nom traduit tant qu'il
     n'est pas changé ; un nom différent devient un nom personnalisé.
   - Salle et enseignant de la matière : repris par défaut par ses cours.
   - Archiver : la matière disparaît des listes et des formulaires ; ses
     cours, devoirs, évaluations et notes sont gardés (rien n'est
     supprimé). Réactiver la remet telle quelle.
   Tout passe par les dépôts ; plusieurs écritures = une transaction.
   ========================================================= */
import type { ReadyDatabase } from "../../db/open";
import type { Color, Icon } from "../../domain/schemas/common";
import type { Subject, Teacher } from "../../domain/schemas/subject";
import { t } from "../../i18n";
import { resolveTeacher } from "../schedule/actions";
import { MAX_ROOM, MAX_TEACHER, teacherName } from "../schedule/course-form";
import { subjectName, toSubjectDraft } from "./subjects";

export interface SubjectEditValues {
  name: string;
  color: Color;
  icon: Icon;
  room: string;
  teacher: string;
}

export interface SubjectChange {
  customName: string | undefined;
  color: Color;
  icon: Icon;
  room: string | undefined;
  teacherName: string | undefined;
}

export type SubjectEditCheck = { ok: true; change: SubjectChange } | { ok: false; error: string };

const clean = (text: string) => text.trim().replace(/\s+/g, " ");

export function editValuesOf(subject: Subject, teachers: readonly Teacher[]): SubjectEditValues {
  return { name: subjectName(subject), color: subject.color, icon: subject.icon, room: subject.room ?? "", teacher: teacherName(teachers, subject.teacherId) ?? "" };
}

export function checkSubjectEdit(subject: Subject, values: SubjectEditValues): SubjectEditCheck {
  const named = toSubjectDraft(values);
  if (!named.ok) return named;
  const room = clean(values.room);
  const teacher = clean(values.teacher);
  if ([...room].length > MAX_ROOM) return { ok: false, error: t("course.error.room", { max: MAX_ROOM }) };
  if ([...teacher].length > MAX_TEACHER) return { ok: false, error: t("course.error.teacher", { max: MAX_TEACHER }) };
  const name = named.draft.customName as string;
  // Nom du catalogue inchangé : il reste traduit (pas de nom personnalisé)
  const catalogName = subject.catalogKey === undefined ? undefined : subjectName({ catalogKey: subject.catalogKey });
  return {
    ok: true,
    change: {
      customName: name === catalogName ? undefined : name,
      color: values.color,
      icon: values.icon,
      room: room === "" ? undefined : room,
      teacherName: teacher === "" ? undefined : teacher,
    },
  };
}

type EditDb = Pick<ReadyDatabase, "repositories" | "transaction">;

export function updateSubject(db: EditDb, subject: Subject, change: SubjectChange): Promise<Subject> {
  return db.transaction(async () => {
    const teacherId = await resolveTeacher(db, change.teacherName);
    return db.repositories.subjects.update(
      subject.id,
      { customName: change.customName, color: change.color, icon: change.icon, room: change.room, teacherId },
      { expectedRev: subject.rev },
    );
  });
}

export function archiveSubject(db: EditDb, subject: Subject): Promise<Subject> {
  return db.repositories.subjects.archive(subject.id, { expectedRev: subject.rev });
}

export function unarchiveSubject(db: EditDb, subject: Subject): Promise<Subject> {
  return db.repositories.subjects.unarchive(subject.id, { expectedRev: subject.rev });
}
