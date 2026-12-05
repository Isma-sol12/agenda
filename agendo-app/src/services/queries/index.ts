/* Requêtes métier : fonctions pures sur le jeu de données validé. */
export { daySchedule, isAbsent, nextCourse, NEXT_COURSE_HORIZON_DAYS, sessionOn, type DaySchedule, type NextCourse, type ScheduledCourse, type ScheduledStatus } from "./schedule";
export { DUE_KINDS, dueKindOf, homeworkByDueDate, type DueGroup, type DueKind, type HomeworkItem, type HomeworkQueryOptions } from "./homework";
export { yearAverages, subjectAverages, isCounted, DEFAULT_SUBJECT_WEIGHT, type YearAverages, type SubjectAverages, type RejectedGrade } from "./averages";
