/* Sauvegarde dans l'interface : aperçu, résumés, rappel d'export après 30 jours, messages d'erreur */
import { describe, expect, it } from "vitest";
import { make } from "../../../tests/fixtures/domain";
import { sampleDataset } from "../../../tests/fixtures/domain";
import { RepositoryError } from "../../db/errors";
import { countContent } from "../../domain/backup";
import { emptyDataset } from "../../domain/dataset";
import { contentOf } from "../../../tests/fixtures/backup";
import { countsSummary, formatWhen, hasStudentData, isReminderDue, PREVIEW_KINDS, previewRows, reminderReference, restoreErrorMessage, trashCount } from "./backup";

const DAY = 86_400_000;

describe("aperçu", () => {
  const sample = sampleDataset();
  const incoming = countContent(contentOf(sample.data));
  const current = countContent(contentOf({ ...emptyDataset(), subjects: [make.subject(), { ...make.subject(), deletedAt: "2026-12-01T10:00:00.000Z" } as never] }));

  it("une ligne par type de données, plus « Autres éléments » (exceptions de l'horaire, grilles horaires)", () => {
    const rows = previewRows(incoming, current);
    expect(rows.map((r) => r.key)).toEqual([...PREVIEW_KINDS, "other"]);
    expect(rows.find((r) => r.key === "subjects")).toEqual({ key: "subjects", label: "Matières", incoming: 2, current: 1 });
    expect(rows.find((r) => r.key === "grades")).toMatchObject({ label: "Notes", incoming: 2, current: 0 });
    expect(rows.at(-1)).toEqual({ key: "other", label: "Autres éléments", incoming: 2, current: 0 });
  });

  it("corbeille comptée à part", () => {
    expect(trashCount(incoming)).toBe(0);
    expect(trashCount(current)).toBe(1);
  });

  it("résumé d'une copie : seulement ce qui existe ; « Aucune donnée » sinon", () => {
    expect(countsSummary(incoming)).toBe("2 matière(s) · 4 période(s) · 1 cours · 1 devoir(s) · 2 note(s)");
    expect(countsSummary(countContent(contentOf(emptyDataset())))).toBe("Aucune donnée");
  });

  it("date et heure au format suisse, heure de l'appareil", () => {
    expect(formatWhen(new Date(2026, 11, 3, 9, 5).toISOString())).toBe("03.12.2026 à 09:05");
  });
});

describe("rappel d'export après 30 jours", () => {
  const now = new Date("2026-12-03T10:00:00.000Z");
  const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  const withData = (settings: Record<string, unknown>, profile?: Record<string, unknown>) => ({
    ...emptyDataset(),
    subjects: [make.subject()],
    settings: make.settings(settings),
    ...(profile === undefined ? {} : { profile: make.profile(profile) }),
  });

  it("données de l'élève : toute collection, hors éléments supprimés", () => {
    expect(hasStudentData(emptyDataset())).toBe(false);
    expect(hasStudentData({ ...emptyDataset(), grades: [{ ...make.grade(), deletedAt: "2026-12-01T10:00:00.000Z" } as never] })).toBe(false);
    expect(hasStudentData({ ...emptyDataset(), homework: [make.homework()] })).toBe(true);
  });

  it("départ : dernier export, sinon fin du premier lancement, sinon création du profil", () => {
    const profile = make.profile({ onboardingDoneAt: ago(5) });
    expect(reminderReference(make.settings({ lastBackupAt: ago(1) }), profile)).toBe(ago(1));
    expect(reminderReference(make.settings(), profile)).toBe(ago(5));
    expect(reminderReference(undefined, make.profile())).toBe("2026-08-20T08:00:00.000Z");
    expect(reminderReference(undefined, undefined)).toBeUndefined();
  });

  it("export de moins de 30 jours : pas de rappel ; 30 jours ou plus : rappel", () => {
    expect(isReminderDue(withData({ lastBackupAt: ago(29) }), now)).toBe(false);
    expect(isReminderDue(withData({ lastBackupAt: ago(30) }), now)).toBe(true);
    expect(isReminderDue(withData({ lastBackupAt: ago(45) }), now)).toBe(true);
  });

  it("jamais exporté : pas de rappel le premier mois après la configuration, ensuite oui", () => {
    expect(isReminderDue(withData({}, { onboardingDoneAt: ago(2) }), now)).toBe(false);
    expect(isReminderDue(withData({}, { onboardingDoneAt: ago(31) }), now)).toBe(true);
  });

  it("sans données : jamais de rappel", () => {
    expect(isReminderDue({ ...emptyDataset(), settings: make.settings({ lastBackupAt: ago(90) }) }, now)).toBe(false);
  });
});

describe("messages d'échec de restauration : toujours « rien n'a été modifié »", () => {
  it("un message clair par cas", () => {
    const messages = [
      restoreErrorMessage(new RepositoryError("storageFull", "x")),
      restoreErrorMessage(new RepositoryError("integrity", "x")),
      restoreErrorMessage(new RepositoryError("notFound", "x")),
      restoreErrorMessage(new RepositoryError("incompatible", "x")),
      restoreErrorMessage(new RepositoryError("storageError", "x")),
      restoreErrorMessage(new Error("inattendu")),
    ];
    expect(messages[0]).toContain("Plus assez de place");
    expect(messages[1]).toContain("ne correspond plus à l'aperçu");
    expect(messages[2]).toContain("n'existe plus");
    expect(messages[3]).toContain("export brut");
    expect(messages[4]).toBe("La restauration a échoué. Rien n'a été modifié.");
    expect(messages[5]).toBe(messages[4]);
    for (const m of messages) expect(m).toContain("Rien n'a été modifié.");
  });
});
