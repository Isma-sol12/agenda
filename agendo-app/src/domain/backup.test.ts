/* Tests du contenu des sauvegardes : schéma, doublons, incohérences, résumés */
import { describe, expect, it } from "vitest";
import { contentOf, sampleBackup } from "../../tests/fixtures/backup";
import { deleted, make, raw, uuid } from "../../tests/fixtures/domain";
import { checkBackupContent, contentToDataset, countContent, latestStamp } from "./backup";
import { emptyDataset } from "./dataset";
import { BackupContentSchema, BackupFileSchema, DeletionLogEntrySchema, MAX_PROFILES, type BackupContent, type DeletionLogEntryRecord } from "./schemas/backup";
import type { z } from "zod";

const logEntry = (o: Record<string, unknown> = {}) => ({
  id: uuid(),
  batchId: uuid(),
  kind: "softDelete",
  collection: "subjects",
  recordId: uuid(),
  rootId: uuid(),
  at: "2026-12-01T10:00:00.000Z",
  ...o,
});

describe("schéma des sauvegardes", () => {
  it("le contenu d'exemple est accepté ; le type de l'entrée de journal correspond au schéma", () => {
    expect(BackupContentSchema.safeParse(sampleBackup().content).success).toBe(true);
    expect(BackupFileSchema.safeParse(sampleBackup().file).success).toBe(true);
    const parsed: DeletionLogEntryRecord = DeletionLogEntrySchema.parse(logEntry({ field: "courseId", kind: "detach" })) satisfies z.infer<typeof DeletionLogEntrySchema>;
    expect(parsed.field).toBe("courseId");
  });
  it("champ inconnu, format ou version inattendus : refusés", () => {
    const { file, content } = sampleBackup();
    expect(BackupFileSchema.safeParse({ ...file, extra: 1 }).success).toBe(false);
    expect(BackupFileSchema.safeParse({ ...file, formatVersion: 3 }).success).toBe(false);
    expect(BackupFileSchema.safeParse({ ...file, format: "autre" }).success).toBe(false);
    expect(BackupContentSchema.safeParse({ ...content, photos: [] }).success).toBe(false);
    expect(BackupContentSchema.safeParse({ ...content, subjects: [{ ...raw.subject(), script: "<script>" }] }).success).toBe(false);
  });
  it("journal : genre et table fermés, champ limité", () => {
    expect(DeletionLogEntrySchema.safeParse(logEntry({ kind: "drop" })).success).toBe(false);
    expect(DeletionLogEntrySchema.safeParse(logEntry({ collection: "settings" })).success).toBe(false);
    expect(DeletionLogEntrySchema.safeParse(logEntry({ field: "x".repeat(65) })).success).toBe(false);
  });
  it("au plus un profil actif ; nombre de profils limité", () => {
    const { content } = sampleBackup();
    const two = { ...content, profile: [make.profile(), make.profile()] };
    expect(BackupContentSchema.safeParse(two).success).toBe(false);
    expect(BackupContentSchema.safeParse({ ...content, profile: [deleted(make.profile()), make.profile()] }).success).toBe(true);
    const many = Array.from({ length: MAX_PROFILES + 1 }, () => deleted(make.profile()));
    expect(BackupContentSchema.safeParse({ ...content, profile: many }).success).toBe(false);
  });
});

describe("checkBackupContent", () => {
  it("contenu cohérent : rien à signaler", () => {
    expect(checkBackupContent(sampleBackup().content)).toEqual({ blocking: [], integrityIssues: [] });
  });
  it("doublon dans une table, dans les profils ou dans le journal : bloquant (une donnée serait perdue)", () => {
    const { content, maths } = sampleBackup();
    const profile = make.profile();
    const entry = logEntry() as unknown as DeletionLogEntryRecord;
    const check = checkBackupContent({ ...content, subjects: [...content.subjects, maths], profile: [profile, deleted(profile)], deletionLog: [entry, entry] });
    expect(check.blocking).toEqual([
      { code: "duplicateId", table: "subjects", id: maths.id },
      { code: "duplicateId", table: "profile", id: profile.id },
      { code: "duplicateId", table: "deletionLog", id: entry.id },
    ]);
    // Le doublon déjà bloquant n'est pas répété dans les incohérences
    expect(check.integrityIssues.filter((i) => i.code === "duplicateId")).toEqual([]);
  });
  it("même identifiant dans deux tables : signalé (incohérence), pas bloquant", () => {
    const { content, maths } = sampleBackup();
    const teacher = make.teacher({ id: maths.id });
    const check = checkBackupContent({ ...content, teachers: [...content.teachers, teacher] });
    expect(check.blocking).toEqual([]);
    expect(check.integrityIssues.map((i) => i.code)).toContain("duplicateId");
  });
  it("référence cassée : signalée", () => {
    const { content } = sampleBackup();
    const orphan = make.homework({ subjectId: uuid(404) });
    expect(checkBackupContent({ ...content, homework: [orphan] }).integrityIssues).toMatchObject([{ code: "missingReference", id: orphan.id }]);
  });
});

describe("résumés", () => {
  it("contentToDataset : profil actif seulement, réglages s'il y en a", () => {
    const { content, data } = sampleBackup();
    expect(contentToDataset(content)).toEqual(data);
    const bare = contentToDataset({ ...contentOf(emptyDataset()), profile: [deleted(make.profile())] });
    expect(bare).toEqual(emptyDataset());
  });
  it("countContent : actifs et supprimés par table", () => {
    const { content } = sampleBackup();
    const counts = countContent({ ...content, subjects: [...content.subjects, deleted(make.subject())] });
    expect(counts.subjects).toEqual({ live: 2, deleted: 1 });
    expect(counts.profile).toEqual({ live: 1, deleted: 0 });
    expect(counts.goals).toEqual({ live: 1, deleted: 0 });
  });
  it("latestStamp : modification, suppression, journal et réglages", () => {
    const empty = contentOf(emptyDataset());
    expect(latestStamp(empty)).toBeUndefined();
    const subject = make.subject({ updatedAt: "2026-09-01T08:00:00.000Z" });
    expect(latestStamp({ ...empty, subjects: [subject] })).toBe("2026-09-01T08:00:00.000Z");
    expect(latestStamp({ ...empty, subjects: [subject, deleted(make.subject())] })).toBe("2026-12-01T10:00:00.000Z");
    const later = logEntry({ at: "2027-01-05T10:00:00.000Z" }) as unknown as DeletionLogEntryRecord;
    expect(latestStamp({ ...empty, subjects: [subject], deletionLog: [later] })).toBe("2027-01-05T10:00:00.000Z");
    const settings = make.settings({ updatedAt: "2027-02-01T10:00:00.000Z" });
    expect(latestStamp({ ...empty, deletionLog: [later], settings } as BackupContent)).toBe("2027-02-01T10:00:00.000Z");
  });
});
