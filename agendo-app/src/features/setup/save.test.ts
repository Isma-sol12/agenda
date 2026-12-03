/* Enregistrement de la configuration (étape 3.1) : tout ou rien, jamais de doublon, rien de perdu */
import { describe, expect, it, vi } from "vitest";
import { openReady, seed, testEnv } from "../../../tests/fixtures/db";
import { make } from "../../../tests/fixtures/domain";
import { emptyDataset } from "../../domain/dataset";
import type { Color, Icon, LocalDate, Timestamp } from "../../domain/schemas/common";
import { RepositoryError } from "../../db/errors";
import { loadCatalog } from "../../profiles/catalog";
import { buildSetupDraft, completeSetup, DEFAULT_SETTINGS, profileDraftOf, setCurrentYear, settingsInputOf, setupErrorMessage, updateProfile, type SetupDraft } from "./save";

const d = (s: string) => s as LocalDate;
const NOW = "2026-09-01T08:00:00.000Z" as Timestamp;
const DRAFT: SetupDraft = {
  firstName: "Léa",
  school: { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "andre-chavanne", gradeLevel: 1 },
  year: { label: "2026-2027", start: d("2026-08-24"), end: d("2027-06-25"), periods: [{ start: d("2026-08-24"), end: d("2027-01-29") }, { start: d("2027-02-01"), end: d("2027-06-25") }] },
  subjects: [
    { catalogKey: "maths", color: "#22D3EE" as Color, icon: "📐" as Icon },
    { catalogKey: "francais", customName: "Français renforcé", color: "#F472B6" as Color, icon: "📖" as Icon },
    { customName: "Robotique", color: "#A78BFA" as Color, icon: "💻" as Icon },
  ],
};

describe("premier lancement : completeSetup", () => {
  it("écrit l'année, les périodes, les matières, l'année affichée et le profil configuré", async () => {
    const app = await openReady(testEnv());
    await completeSetup(app, DRAFT, NOW);
    const r = app.repositories;
    const years = await r.years.list();
    expect(years).toHaveLength(1);
    const year = years[0] as (typeof years)[number];
    expect(year).toMatchObject({ label: "2026-2027" });
    expect(await r.periods.listByYear(year.id)).toHaveLength(2);
    expect((await r.subjects.list()).map((s) => s.catalogKey ?? s.customName).sort()).toEqual(["Robotique", "francais", "maths"]);
    expect(await r.settings.get()).toMatchObject({ ...DEFAULT_SETTINGS, currentYearId: year.id });
    expect(await r.profile.get()).toMatchObject({ firstName: "Léa", schoolKey: "andre-chavanne", gradeLevel: 1, onboardingDoneAt: NOW });
  });

  it("prénom absent : profil sans prénom", async () => {
    const app = await openReady(testEnv());
    await completeSetup(app, { ...DRAFT, firstName: undefined, subjects: [] }, NOW);
    const profile = await app.repositories.profile.get();
    expect(profile).toBeDefined();
    expect(profile && "firstName" in profile).toBe(false);
  });

  it("matières déjà présentes : jamais recréées ; réglages existants gardés", async () => {
    const app = await openReady(testEnv());
    const maths = make.subject({ catalogKey: "maths" });
    await seed(app.ctx.db, { ...emptyDataset(), subjects: [maths], settings: make.settings({ theme: "dark" }) });
    await completeSetup(app, DRAFT, NOW);
    const subjects = await app.repositories.subjects.list();
    expect(subjects.filter((s) => s.catalogKey === "maths").map((s) => s.id)).toEqual([maths.id]);
    expect(subjects).toHaveLength(3);
    expect(await app.repositories.settings.get()).toMatchObject({ theme: "dark" });
  });

  it("erreur en cours de route : RIEN n'est écrit (tout ou rien), un nouvel essai réussit", async () => {
    const app = await openReady(testEnv());
    const create = vi.spyOn(app.repositories.subjects, "create").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await expect(completeSetup(app, DRAFT, NOW)).rejects.toMatchObject({ code: "storageFull" });
    expect(await app.repositories.years.list()).toEqual([]);
    expect(await app.repositories.profile.get()).toBeUndefined();
    expect(await app.repositories.settings.get()).toBeUndefined();
    create.mockRestore();
    await completeSetup(app, DRAFT, NOW);
    expect(await app.repositories.profile.get()).toMatchObject({ onboardingDoneAt: NOW });
  });
});

describe("modifications ultérieures", () => {
  it("année affichée changée, autres réglages gardés", async () => {
    const app = await openReady(testEnv());
    const year = make.year();
    await seed(app.ctx.db, { ...emptyDataset(), years: [year], settings: make.settings({ theme: "light", weekAReference: "2026-08-24" }) });
    await setCurrentYear(app, year.id);
    expect(await app.repositories.settings.get()).toMatchObject({ theme: "light", weekAReference: "2026-08-24", currentYearId: year.id });
  });

  it("réglages sans champs gérés par la base ; défauts sans réglages", () => {
    const settings = make.settings({ theme: "dark" });
    expect(settingsInputOf(settings)).not.toHaveProperty("deviceId");
    expect(settingsInputOf(settings)).not.toHaveProperty("updatedAt");
    expect(settingsInputOf(settings)).toMatchObject({ theme: "dark" });
    expect(settingsInputOf(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it("profil : brouillon sans champs de synchronisation", () => {
    const draft = profileDraftOf(make.profile());
    for (const key of ["id", "createdAt", "updatedAt", "rev", "updatedBy"]) expect(draft).not.toHaveProperty(key);
    expect(draft).toMatchObject({ firstName: "Bao" });
  });

  it("prénom effacé ou changé : école et date de configuration gardées", async () => {
    const app = await openReady(testEnv());
    await completeSetup(app, DRAFT, NOW);
    const profile = await app.repositories.profile.get();
    const cleared = await updateProfile(app, profile as NonNullable<typeof profile>, { firstName: undefined });
    expect(cleared).not.toHaveProperty("firstName");
    expect(cleared).toMatchObject({ schoolKey: "andre-chavanne", onboardingDoneAt: NOW });
    expect(await updateProfile(app, cleared, { firstName: "Bao" })).toMatchObject({ firstName: "Bao", onboardingDoneAt: NOW });
  });

  it("changer d'école : l'autre forme (liste / nom saisi) est effacée ; matières et notes intactes", async () => {
    const app = await openReady(testEnv());
    await completeSetup(app, DRAFT, NOW);
    const before = await app.repositories.subjects.list();
    const profile = await app.repositories.profile.get();
    const custom = await updateProfile(app, profile as NonNullable<typeof profile>, { cantonKey: "other", schoolTypeKey: "autre", customSchoolName: "Lycée du Lac", gradeLevel: 2 });
    expect(custom).toMatchObject({ customSchoolName: "Lycée du Lac", onboardingDoneAt: NOW, firstName: "Léa" });
    expect(custom).not.toHaveProperty("schoolKey");
    const listed = await updateProfile(app, custom, { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "calvin", gradeLevel: 2 });
    expect(listed).toMatchObject({ schoolKey: "calvin" });
    expect(listed).not.toHaveProperty("customSchoolName");
    expect(await app.repositories.subjects.list()).toEqual(before);
  });

  it("profil modifié entre-temps (autre onglet) : conflit, rien n'est écrasé", async () => {
    const app = await openReady(testEnv());
    await completeSetup(app, DRAFT, NOW);
    const stale = await app.repositories.profile.get();
    await updateProfile(app, stale as NonNullable<typeof stale>, { firstName: "Autre onglet" });
    await expect(updateProfile(app, stale as NonNullable<typeof stale>, { firstName: "Ici" })).rejects.toMatchObject({ code: "conflict" });
    expect(await app.repositories.profile.get()).toMatchObject({ firstName: "Autre onglet" });
  });
});

describe("réponses du premier lancement → brouillon", () => {
  const catalog = loadCatalog();
  const answers = {
    firstName: "  Léa ",
    school: { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "andre-chavanne", customSchoolName: "", gradeLevel: 1 },
    year: { label: "2026-2027", start: "2026-08-24", end: "2027-06-25", periods: [{ start: "2026-08-24", end: "2027-06-25" }] },
    subjects: [],
  };
  it("réponses contrôlées et nettoyées", () => {
    expect(buildSetupDraft(catalog, answers)).toEqual({ firstName: "Léa", school: DRAFT.school, year: { label: "2026-2027", start: "2026-08-24", end: "2027-06-25", periods: [{ start: "2026-08-24", end: "2027-06-25" }] }, subjects: [] });
  });
  it("une réponse invalide : refus « validation », rien ne sera écrit", () => {
    for (const broken of [{ ...answers, firstName: "x".repeat(31) }, { ...answers, school: { ...answers.school, gradeLevel: undefined } }, { ...answers, year: { ...answers.year, periods: [] } }]) {
      expect(() => buildSetupDraft(catalog, broken)).toThrow(expect.objectContaining({ code: "validation" }));
    }
  });
});

describe("messages d'erreur", () => {
  it("un message clair par cas ; dans tous les cas rien n'a été enregistré", () => {
    expect(setupErrorMessage(new RepositoryError("storageFull", "x"))).toBe("Espace de stockage plein : rien n'a été enregistré.");
    expect(setupErrorMessage(new RepositoryError("inUse", "x"))).toBe("Une période qui contient des notes ne peut pas être retirée.");
    expect(setupErrorMessage(new RepositoryError("validation", "x"))).toBe("Certaines valeurs sont invalides : rien n'a été enregistré.");
    expect(setupErrorMessage(new RepositoryError("integrity", "x"))).toBe("Certaines valeurs sont invalides : rien n'a été enregistré.");
    expect(setupErrorMessage(new RepositoryError("conflict", "x"))).toBe("Les données ont changé entre-temps. Réessaie.");
    expect(setupErrorMessage(new RepositoryError("storageError", "x"))).toBe("Enregistrement impossible : rien n'a été modifié. Réessaie.");
    expect(setupErrorMessage(new Error("autre"))).toBe("Enregistrement impossible : rien n'a été modifié. Réessaie.");
  });
});
