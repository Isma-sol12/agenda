/* Tests des avertissements et des messages de refus, et du parcours complet prévu pour l'interface */
import { describe, expect, it } from "vitest";
import { contentOf, fileOf, sampleBackup } from "../../../tests/fixtures/backup";
import { openReady, seed, testEnv } from "../../../tests/fixtures/db";
import { make, uuid } from "../../../tests/fixtures/domain";
import { emptyDataset } from "../../domain/dataset";
import type { BackupFile } from "../../domain/schemas/backup";
import { MAX_BACKUP_BYTES, parseBackupText, serializeBackup, type ParseError } from "./format";
import { exportWarnings, importWarnings, parseErrorMessage, warningMessage, type BackupWarning } from "./messages";
import { previewBackup } from "./preview";

describe("avertissements d'export", () => {
  const small = serializeBackup(sampleBackup().file);
  it("toujours : fichier en clair ; selon le cas : quarantaine, incohérences, taille", () => {
    expect(exportWarnings({ integrityIssues: [], quarantinedCount: 0 }, small)).toEqual([{ code: "plainText" }]);
    const big = { ...small, bytes: MAX_BACKUP_BYTES + 1, exceedsImportLimit: true };
    const issue = { code: "missingReference", collection: "homework", id: "x" } as const;
    expect(exportWarnings({ integrityIssues: [issue], quarantinedCount: 2 }, big)).toEqual([
      { code: "plainText" },
      { code: "quarantinedNotIncluded", count: 2 },
      { code: "exportHasIntegrityIssues", count: 1 },
      { code: "exceedsImportLimit", bytes: MAX_BACKUP_BYTES + 1, max: MAX_BACKUP_BYTES },
    ]);
  });
  it("messages clairs", () => {
    const all: BackupWarning[] = [
      { code: "plainText" },
      { code: "quarantinedNotIncluded", count: 2 },
      { code: "exportHasIntegrityIssues", count: 1 },
      { code: "exceedsImportLimit", bytes: 6 * 1024 * 1024, max: MAX_BACKUP_BYTES },
      { code: "replacesData" },
      { code: "integrityIssues", count: 3 },
    ];
    const messages = all.map(warningMessage);
    expect(messages.every((m) => m.length > 20)).toBe(true);
    expect(messages[1]).toContain("export brut");
    expect(messages[3]).toContain("6,0 Mo");
    expect(messages[3]).toContain("ne pourra pas être réimporté dans cette version");
    expect(messages[4]).toContain("copie de sécurité");
    expect(messages[5]).toContain("3 incohérence(s)");
  });
});

describe("messages de refus", () => {
  it("un message pour chaque code ; toujours « rien n'a été modifié »", () => {
    const errors: ParseError[] = [
      { code: "tooLarge", bytes: 7 * 1024 * 1024, max: MAX_BACKUP_BYTES },
      { code: "empty" },
      { code: "unreadable", message: "x" },
      { code: "invalidJson", message: "x" },
      { code: "unknownFormat" },
      { code: "legacyApp" },
      { code: "rawExport" },
      { code: "newerFormat", formatVersion: 2 },
      { code: "invalidFormatVersion" },
      { code: "migrationMissing", from: 1 },
      { code: "invalidContent", issues: [], total: 4 },
      { code: "duplicateIds", issues: [] },
    ];
    for (const error of errors) expect(parseErrorMessage(error)).toContain("Rien n'a été modifié.");
    expect(parseErrorMessage(errors[0] as ParseError)).toContain("7,0 Mo");
    expect(parseErrorMessage({ code: "legacyApp" })).toContain("prochaine version");
    expect(parseErrorMessage({ code: "invalidContent", issues: [], total: 4 })).toContain("4 problème(s)");
  });
});

describe("parcours complet prévu pour l'interface", () => {
  it("exporter sur un appareil, restaurer sur un autre (aperçu, avertissements, copie de sécurité, annulation)", async () => {
    // Appareil 1 : « Exporter mes données »
    const source = await openReady(testEnv());
    await seed(source.ctx.db, sampleBackup().data);
    const exported = await source.exportBackup();
    const file = serializeBackup(exported.backup);
    expect(exportWarnings(exported, file)).toEqual([{ code: "plainText" }]);

    // Appareil 2 (avec déjà une matière) : « Restaurer une sauvegarde »
    const target = await openReady(testEnv());
    const existing = make.subject({ catalogKey: "chimie" });
    await seed(target.ctx.db, { ...emptyDataset(), subjects: [existing] });
    const parsed = parseBackupText(file.text);
    if (!parsed.ok) throw new Error(parsed.error.code);
    const preview = previewBackup(parsed, (await target.exportBackup()).backup.content);
    expect(importWarnings(preview)).toEqual([{ code: "replacesData" }]);
    const { snapshotId } = await target.importBackup(parsed.backup.content);
    expect((await target.readDataset()).subjects).toHaveLength(2);

    // « Annuler la restauration »
    await target.restoreSnapshot(snapshotId);
    expect((await target.readDataset()).subjects).toEqual([existing]);
  });
  it("fichier incohérent : avertissement, puis accord explicite pour CE nombre d'incohérences", async () => {
    const app = await openReady(testEnv());
    const orphans = [make.homework({ subjectId: uuid(404) }), make.homework({ subjectId: uuid(405) })];
    const parsed = parseBackupText(serializeBackup(fileOf({ ...contentOf(emptyDataset()), homework: orphans })).text);
    if (!parsed.ok) throw new Error(parsed.error.code);
    const warnings = importWarnings(previewBackup(parsed, (await app.exportBackup()).backup.content));
    expect(warnings).toEqual([{ code: "integrityIssues", count: 2 }]);
    await expect(app.importBackup(parsed.backup.content)).rejects.toMatchObject({ code: "integrity" });
    const count = warnings[0]?.code === "integrityIssues" ? warnings[0].count : 0;
    const result = await app.importBackup(parsed.backup.content, { allowIntegrityIssues: { acknowledgedCount: count } });
    expect(result.integrityIssues).toHaveLength(2);
  });
  it("sauvegarde de l'ancienne application : reconnue, rien n'est importé", async () => {
    const app = await openReady(testEnv());
    const legacy = JSON.stringify({ application: "agenda-chavanne", exporteLe: "2026-06-01", donnees: { version: 2, matieres: [] } });
    const parsed = parseBackupText(legacy);
    expect(parsed).toEqual({ ok: false, error: { code: "legacyApp" } });
    expect(await app.ctx.db.snapshots.count()).toBe(0);
    expect(await app.readDataset()).toEqual(emptyDataset());
  });
  it("export trop gros : produit quand même, avec l'avertissement « non réimportable »", () => {
    const huge = serializeBackup({ ...sampleBackup().file, exportedAt: "x".repeat(MAX_BACKUP_BYTES) } as unknown as BackupFile);
    expect(exportWarnings({ integrityIssues: [], quarantinedCount: 0 }, huge).map((w) => w.code)).toContain("exceedsImportLimit");
    expect(parseBackupText(huge.text)).toMatchObject({ ok: false, error: { code: "tooLarge" } });
  });
});
