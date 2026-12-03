/* Tous les dépôts, créés pour une base ouverte. */
import type { DbContext } from "../context";
import { AssessmentsRepository } from "./assessments";
import { CourseExceptionsRepository } from "./courseExceptions";
import { CoursesRepository } from "./courses";
import { GoalsRepository } from "./goals";
import { GradesRepository } from "./grades";
import { HolidaysRepository } from "./holidays";
import { HomeworkRepository } from "./homework";
import { LessonSlotSetsRepository } from "./lessonSlotSets";
import { PeriodsRepository } from "./periods";
import { ProfileRepository } from "./profile";
import { SettingsRepository } from "./settings";
import { SubjectsRepository } from "./subjects";
import { TeachersRepository } from "./teachers";
import { YearsRepository } from "./years";

export function createRepositories(ctx: DbContext) {
  return {
    years: new YearsRepository(ctx),
    periods: new PeriodsRepository(ctx),
    holidays: new HolidaysRepository(ctx),
    teachers: new TeachersRepository(ctx),
    subjects: new SubjectsRepository(ctx),
    courses: new CoursesRepository(ctx),
    courseExceptions: new CourseExceptionsRepository(ctx),
    homework: new HomeworkRepository(ctx),
    assessments: new AssessmentsRepository(ctx),
    grades: new GradesRepository(ctx),
    goals: new GoalsRepository(ctx),
    lessonSlotSets: new LessonSlotSetsRepository(ctx),
    profile: new ProfileRepository(ctx),
    settings: new SettingsRepository(ctx),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
