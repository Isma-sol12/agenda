/* Requêtes métier : fonctions pures sur le jeu de données validé. */
export { daySchedule, nextCourse, NEXT_COURSE_HORIZON_DAYS, type DaySchedule, type NextCourse, type ScheduledCourse, type ScheduledStatus } from "./schedule";
export { homeworkByDueDate, type DueGroup, type DueKind, type HomeworkItem, type HomeworkQueryOptions } from "./homework";
export { yearAverages, subjectAverages, isCounted, DEFAULT_SUBJECT_WEIGHT, type YearAverages, type SubjectAverages, type RejectedGrade } from "./averages";
