/* Tests de l'aperçu avant import */
import { describe, expect, it } from "vitest";
import { contentOf, sampleBackup } from "../../../tests/fixtures/backup";
import { deleted, make } from "../../../tests/fixtures/domain";
import { emptyDataset } from "../../domain/dataset";
import { previewBackup } from "./index";

describe("previewBackup", () => {
  it("contenu du fichier et données actuelles qui seront remplacées", () => {
    const { file } = sampleBackup();
    const current = { ...contentOf(emptyDataset()), subjects: [make.subject(), deleted(make.subject())] };
    const preview = previewBackup({ backup: file, integrityIssues: [], sourceFormatVersion: 1 }, current);
    expect(preview).toMatchObject({ exportedAt: file.exportedAt, formatVersion: 2, sourceFormatVersion: 1, hasProfile: true, hasSettings: true, replacesData: true, integrityIssues: [] });
    expect(preview.incoming.grades).toEqual({ live: 2, deleted: 0 });
    expect(preview.current.subjects).toEqual({ live: 1, deleted: 1 });
  });
  it("appareil vide, fichier sans profil actif ni réglages", () => {
    const { file } = sampleBackup();
    const content = { ...file.content, profile: [deleted(make.profile())] };
    Reflect.deleteProperty(content, "settings");
    const preview = previewBackup({ backup: { ...file, content }, integrityIssues: [], sourceFormatVersion: 1 }, contentOf(emptyDataset()));
    expect(preview).toMatchObject({ hasProfile: false, hasSettings: false, replacesData: false });
    expect(preview.incoming.profile).toEqual({ live: 0, deleted: 1 });
  });
});
