/* Tests de lecture des fichiers de sauvegarde : formats, migrations, fichiers piégés et corrompus */
import { describe, expect, it } from "vitest";
import { fileOf, sampleBackup } from "../../../tests/fixtures/backup";
import { make, raw, uuid } from "../../../tests/fixtures/domain";
import { BACKUP_FORMAT_VERSION, type BackupFile } from "../../domain/schemas/backup";
import type { LocalDate } from "../../domain/schemas/common";
import { MAX_BACKUP_BYTES, MAX_REPORTED_ISSUES, backupFileName, migrateFormat, parseBackupText, readBackupFile, serializeBackup } from "./format";

const text = (value: unknown) => JSON.stringify(value);
const codeOf = (t: string) => {
  const result = parseBackupText(t);
  return result.ok ? "ok" : result.error.code;
};

describe("parseBackupText : sauvegarde valide", () => {
  it("aller-retour exact : export → texte → lecture", () => {
    const { file } = sampleBackup();
    const result = parseBackupText(serializeBackup(file).text);
    expect(result).toEqual({ ok: true, backup: file, integrityIssues: [], sourceFormatVersion: BACKUP_FORMAT_VERSION });
  });
  it("incohérences : le fichier est lu, les incohérences sont rendues (l'import demandera un accord)", () => {
    const { content } = sampleBackup();
    const orphan = make.homework({ subjectId: uuid(404) });
    const result = parseBackupText(text(fileOf({ ...content, homework: [orphan] })));
    expect(result.ok && result.integrityIssues).toMatchObject([{ code: "missingReference" }]);
  });
});

describe("parseBackupText : refus, sans jamais lever d'erreur", () => {
  it("vide, JSON invalide ou tronqué", () => {
    expect(codeOf("")).toBe("empty");
    expect(codeOf("   \n")).toBe("empty");
    expect(codeOf("{ pas du json")).toBe("invalidJson");
    const full = serializeBackup(sampleBackup().file).text;
    expect(codeOf(full.slice(0, full.length / 2))).toBe("invalidJson"); // fichier coupé pendant la copie
    expect(codeOf("\u0000\u0001\u0002")).toBe("invalidJson"); // fichier binaire
  });
  it("trop gros (5 Mo, comptés en octets UTF-8)", () => {
    const result = parseBackupText(" ".repeat(MAX_BACKUP_BYTES + 1));
    expect(result).toEqual({ ok: false, error: { code: "tooLarge", bytes: MAX_BACKUP_BYTES + 1, max: MAX_BACKUP_BYTES } });
    // 2 octets par « é » : refusé même si le nombre de caractères est sous la limite
    expect(codeOf("é".repeat(MAX_BACKUP_BYTES / 2 + 1))).toBe("tooLarge");
  });
  it("formats reconnus mais non importables, et formats inconnus", () => {
    expect(codeOf(text({ format: "agendo-raw-export", stores: {} }))).toBe("rawExport");
    expect(codeOf(text({ application: "agenda-chavanne", exporteLe: "2026-01-01", donnees: {} }))).toBe("legacyApp");
    expect(codeOf(text({ format: "autre" }))).toBe("unknownFormat");
    expect(codeOf("[]")).toBe("unknownFormat");
    expect(codeOf("null")).toBe("unknownFormat");
    expect(codeOf("42")).toBe("unknownFormat");
    expect(codeOf('"agendo-backup"')).toBe("unknownFormat");
  });
  it("version de format plus récente que l'app, ou invalide", () => {
    const { file } = sampleBackup();
    expect(parseBackupText(text({ ...file, formatVersion: 3 }))).toEqual({ ok: false, error: { code: "newerFormat", formatVersion: 3 } });
    for (const formatVersion of [0, -1, 1.5, "1", null]) expect(codeOf(text({ ...file, formatVersion }))).toBe("invalidFormatVersion");
    const noVersion: Record<string, unknown> = { ...file };
    Reflect.deleteProperty(noVersion, "formatVersion");
    expect(codeOf(text(noVersion))).toBe("invalidFormatVersion");
  });
  it("contenu invalide : problèmes décrits (chemin, message), liste limitée", () => {
    const { file } = sampleBackup();
    const bad = { ...file, content: { ...file.content, subjects: [{ ...raw.subject(), color: "red" }] } };
    const result = parseBackupText(text(bad));
    expect(result.ok ? undefined : result.error).toMatchObject({ code: "invalidContent", issues: [{ path: "content.subjects.0.color" }], total: 1 });
    const many = { ...file, content: { ...file.content, homework: Array.from({ length: 30 }, () => ({ ...raw.homework(), dueDate: "2026-02-31" })) } };
    const tooMany = parseBackupText(text(many));
    expect(tooMany.ok ? undefined : tooMany.error).toMatchObject({ code: "invalidContent", total: 30 });
    expect(!tooMany.ok && tooMany.error.code === "invalidContent" && tooMany.error.issues).toHaveLength(MAX_REPORTED_ISSUES);
    expect(parseBackupText(text({ ...file, content: [] }))).toMatchObject({ ok: false, error: { issues: [{ path: "content" }] } });
    expect(parseBackupText(text({ format: "agendo-backup", formatVersion: 1 }))).toMatchObject({ ok: false, error: { code: "invalidContent" } });
  });
  it("identifiants en double : refusés (une donnée serait perdue)", () => {
    const { file, maths } = sampleBackup();
    const result = parseBackupText(text({ ...file, content: { ...file.content, subjects: [...file.content.subjects, maths] } }));
    expect(result).toEqual({ ok: false, error: { code: "duplicateIds", issues: [{ code: "duplicateId", table: "subjects", id: maths.id }] } });
  });
});

describe("fichiers piégés", () => {
  it("__proto__ et constructor : refusés, et aucun objet global n'est pollué", () => {
    const { file } = sampleBackup();
    const json = serializeBackup(file).text;
    const polluted = json.replace('"content":{', '"content":{"__proto__":{"polluted":true},');
    expect(codeOf(polluted)).toBe("invalidContent");
    expect(codeOf(json.replace('{"format"', '{"__proto__":{"polluted":true},"format"'))).toBe("invalidContent");
    expect(codeOf(json.replace('"content":{', '"content":{"constructor":{"prototype":{"polluted":true}},'))).toBe("invalidContent");
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect((Object.prototype as unknown as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
  it("champ inconnu caché dans un enregistrement, script dans un texte trop long : refusés", () => {
    const { file } = sampleBackup();
    const hidden = { ...file, content: { ...file.content, homework: [{ ...file.content.homework[0], onload: "alert(1)" }] } };
    expect(codeOf(text(hidden))).toBe("invalidContent");
    const long = { ...file, content: { ...file.content, homework: [{ ...file.content.homework[0], text: `<script>${"x".repeat(10_000)}</script>` }] } };
    expect(codeOf(text(long))).toBe("invalidContent");
  });
  it("imbrication très profonde : refusée sans planter", () => {
    const depth = 100_000;
    expect(["invalidJson", "unknownFormat"]).toContain(codeOf("[".repeat(depth) + "]".repeat(depth)));
    const deep = `{"format":"agendo-backup","formatVersion":1,"exportedAt":"2026-12-01T09:00:00.000Z","content":${'{"a":'.repeat(5000)}1${"}".repeat(5000)}}`;
    expect(codeOf(deep)).toBe("invalidContent");
  });
  it("nombres extrêmes, dates impossibles, identifiants non UUID : refusés", () => {
    const { file } = sampleBackup();
    const withGrade = (o: Record<string, unknown>) => text({ ...file, content: { ...file.content, grades: [{ ...file.content.grades[1], ...o }] } });
    expect(codeOf(withGrade({ value: 1e308 }))).toBe("invalidContent");
    expect(codeOf(withGrade({ value: -1 }))).toBe("invalidContent");
    expect(codeOf(withGrade({ date: "2026-02-30" }))).toBe("invalidContent");
    expect(codeOf(withGrade({ id: "1" }))).toBe("invalidContent");
    expect(codeOf(withGrade({ rev: 0 }))).toBe("invalidContent");
  });
});

describe("migrations de format", () => {
  it("un fichier ancien passe par chaque migration, dans l'ordre", () => {
    const steps: number[] = [];
    const migrations = {
      1: (r: Record<string, unknown>) => (steps.push(1), { ...r, renamed: r["old"] }),
      2: (r: Record<string, unknown>) => (steps.push(2), { ...r, added: true }),
    };
    expect(migrateFormat({ formatVersion: 1, old: "x" }, migrations, 3)).toEqual({ ok: true, from: 1, value: { formatVersion: 3, old: "x", renamed: "x", added: true } });
    expect(steps).toEqual([1, 2]);
    expect(migrateFormat({ formatVersion: 3 }, migrations, 3)).toEqual({ ok: true, from: 3, value: { formatVersion: 3 } });
  });
  it("migration manquante : refus clair", () => {
    expect(migrateFormat({ formatVersion: 1 }, {}, 2)).toEqual({ ok: false, error: { code: "migrationMissing", from: 1 } });
  });
  it("parseBackupText utilise les migrations publiées (aucune pour le format 1)", () => {
    const { file } = sampleBackup();
    expect(parseBackupText(text(file), {}).ok).toBe(true);
  });
});

describe("fichiers", () => {
  const blob = (size: number, read: () => Promise<string>) => ({ size, text: read }) as unknown as Blob;
  it("readBackupFile : trop gros refusé SANS lecture ; lecture impossible ; contenu analysé", async () => {
    let read = false;
    const huge = blob(MAX_BACKUP_BYTES + 1, () => ((read = true), Promise.resolve("")));
    expect(await readBackupFile(huge)).toEqual({ ok: false, error: { code: "tooLarge", bytes: MAX_BACKUP_BYTES + 1, max: MAX_BACKUP_BYTES } });
    expect(read).toBe(false);
    expect(await readBackupFile(blob(10, () => Promise.reject(new Error("illisible"))))).toEqual({ ok: false, error: { code: "unreadable", message: "illisible" } });
    expect(await readBackupFile(blob(10, () => Promise.reject("refus")))).toEqual({ ok: false, error: { code: "unreadable", message: "refus" } });
    const good = serializeBackup(sampleBackup().file).text;
    expect((await readBackupFile(blob(good.length, () => Promise.resolve(good)))).ok).toBe(true);
    // Sans Blob.text() (anciens navigateurs, jsdom) : FileReader, en UTF-8
    const file = new Blob([good]);
    expect(typeof (file as { text?: unknown }).text === "function" ? "text" : "reader").toBe("reader");
    expect((await readBackupFile(file)).ok).toBe(true);
    expect(await readBackupFile(new Blob(['"é"']))).toMatchObject({ ok: false, error: { code: "unknownFormat" } });
  });
  it("readBackupFile : erreur de FileReader", async () => {
    const original = FileReader.prototype.readAsText;
    FileReader.prototype.readAsText = function (this: FileReader) {
      Object.defineProperty(this, "error", { value: null });
      setTimeout(() => this.onerror?.(new ProgressEvent("error") as ProgressEvent<FileReader>));
    };
    try {
      expect(await readBackupFile(new Blob(["{}"]))).toEqual({ ok: false, error: { code: "unreadable", message: "lecture impossible" } });
    } finally {
      FileReader.prototype.readAsText = original;
    }
  });
  it("serializeBackup : taille en octets ; un export trop gros est quand même produit, et signalé", () => {
    const small = serializeBackup(sampleBackup().file);
    expect(small).toMatchObject({ exceedsImportLimit: false, bytes: new TextEncoder().encode(small.text).length });
    const big = serializeBackup({ ...sampleBackup().file, exportedAt: "x".repeat(MAX_BACKUP_BYTES) } as unknown as BackupFile);
    expect(big.exceedsImportLimit).toBe(true);
    expect(big.text.length).toBeGreaterThan(MAX_BACKUP_BYTES);
  });
  it("backupFileName", () => {
    expect(backupFileName("2026-12-03" as LocalDate)).toBe("agendo-2026-12-03.json");
  });
});

describe("format 2 (étape 3.3) : compatibilité avec les fichiers du format 1", () => {
  const v1 = (content: unknown) => text({ ...sampleBackup().file, formatVersion: 1, content });

  it("un fichier du format 1 (sans les nouveaux champs) est toujours lu, puis traité comme un format 2", () => {
    const { file, content } = sampleBackup();
    const result = parseBackupText(v1(content));
    expect(result).toEqual({ ok: true, backup: { ...file, formatVersion: 2 }, integrityIssues: [], sourceFormatVersion: 1 });
  });

  it("un fichier qui se dit « format 1 » mais contient un champ du format 2 est refusé (jamais accepté en silence)", () => {
    const { content } = sampleBackup();
    const exception = { ...make.courseException({ kind: "moved", newStart: "13:00", newEnd: "13:45" }), newDate: "2026-12-03" };
    const withMove = parseBackupText(v1({ ...content, courseExceptions: [exception] }));
    expect(withMove).toEqual({ ok: false, error: { code: "invalidContent", total: 1, issues: [{ path: "content.courseExceptions.0.newDate", message: "champ du format 2 dans un fichier de format 1" }] } });
    const withCorrections = parseBackupText(v1({ ...content, settings: { ...content.settings, weekLetterCorrections: [{ from: "2027-01-04", letter: "B" }] } }));
    expect(withCorrections).toMatchObject({ ok: false, error: { code: "invalidContent", issues: [{ path: "content.settings.weekLetterCorrections" }] } });
    // Contenu sans collections ni réglages : la migration ne lève rien, le schéma refuse ensuite
    expect(codeOf(text({ format: "agendo-backup", formatVersion: 1, content: "x" }))).toBe("invalidContent");
  });

  it("format 2 : cours déplacé vers un autre jour et corrections A/B lus et gardés tels quels", () => {
    const { content } = sampleBackup();
    const exception = { ...make.courseException({ kind: "moved" , newRoom: "B1" }), newDate: "2026-12-03" } as never;
    const settings = { ...content.settings, weekLetterCorrections: [{ from: "2027-01-04", letter: "B" }] } as never;
    const result = parseBackupText(text(fileOf({ ...content, courseExceptions: [exception], settings })));
    expect(result.ok && result.backup.content.courseExceptions[0]).toMatchObject({ newDate: "2026-12-03" });
    expect(result.ok && result.backup.content.settings?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "B" }]);
  });

  it("une erreur inattendue d'une migration n'est pas déguisée en refus de contenu", () => {
    const boom = () => {
      throw new TypeError("bug");
    };
    expect(() => migrateFormat({ formatVersion: 1 }, { 1: boom }, 2)).toThrow("bug");
  });
});
