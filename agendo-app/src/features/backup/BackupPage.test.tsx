/* =========================================================
   Écran Sauvegarde (étape 3.2), avec la vraie base (fake-indexeddb)
   et une année scolaire réaliste : export, aperçu, restauration,
   annulation, refus sans modification, copies, protection du stockage.
   ========================================================= */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import { downloadText } from "../../app/download";
import { RepositoryError } from "../../db/errors";
import type { OpenResult, ReadyDatabase } from "../../db/open";
import type { Id } from "../../domain/schemas/common";
import { ToastProvider } from "../../ui/components/Toast";
import { exportData } from "./actions";
import { BackupPage } from "./BackupPage";

vi.mock("../../app/download", () => ({ downloadText: vi.fn() }));

const NOW = new Date("2026-12-03T10:00:00.000Z");
const download = vi.mocked(downloadText);

function stubStorage(storage: object | undefined) {
  vi.stubGlobal("navigator", { ...navigator, storage });
}

beforeEach(() => {
  download.mockClear();
  stubStorage({ persisted: () => Promise.resolve(true) });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function renderWith(opening: Promise<OpenResult>) {
  return render(
    <MemoryRouter initialEntries={["/settings/backup"]}>
      <DatabaseProvider opening={opening}>
        <ClockProvider now={() => NOW}>
          <ToastProvider>
            <BackupPage />
          </ToastProvider>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

/** Appareil configuré, avec une année réaliste. */
async function device() {
  const env = testEnv();
  const db = await openReady(env);
  const ids = await fillSchoolYear(db);
  env.clock.set(NOW.toISOString());
  return { db, env, ids };
}

/** Sauvegarde d'un AUTRE appareil (Léa, trois matières, trois notes), éventuellement modifiée. */
async function otherDeviceBackup(change?: (file: { content: Record<string, unknown> }) => void) {
  const { db, env } = await device();
  env.clock.set("2026-11-20T16:30:00.000Z");
  const { text } = await exportData(db);
  const file = JSON.parse(text) as { content: Record<string, unknown> };
  change?.(file);
  return file;
}

async function otherDeviceFile(change?: (file: { content: Record<string, unknown> }) => void, name = "agendo-2026-11-20.json") {
  return new File([JSON.stringify(await otherDeviceBackup(change))], name, { type: "application/json" });
}

async function shown(db: ReadyDatabase) {
  renderWith(Promise.resolve(db));
  await screen.findByRole("button", { name: "Exporter mes données" });
}

const chooseFile = (file: File) => userEvent.upload(screen.getByLabelText("Fichier de sauvegarde"), file);
const toast = () => screen.getByRole("status");

describe("Sauvegarde : états de l'écran", () => {
  it("ouverture de la base, mode secours", async () => {
    const { unmount } = renderWith(new Promise(() => undefined));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sauvegarde");
    expect(screen.getByRole("link", { name: /Retour aux réglages/ })).toHaveAttribute("href", "/settings");
    expect(screen.getByText("Ouverture des données…")).toBeInTheDocument();
    unmount();
    const rescue = { status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() } as const;
    renderWith(Promise.resolve(rescue));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tes données ne peuvent pas être ouvertes");
  });

  it("lecture impossible : message et « Réessayer »", async () => {
    const { db } = await device();
    const list = vi.spyOn(db, "listSnapshots").mockRejectedValueOnce(new Error("panne"));
    renderWith(Promise.resolve(db));
    expect(await screen.findByRole("alert")).toHaveTextContent("L'état de la sauvegarde n'a pas pu être lu.");
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("button", { name: "Exporter mes données" })).toBeInTheDocument();
    list.mockRestore();
  });
});

describe("Exporter", () => {
  it("jamais exporté → fichier téléchargé, date notée, avertissement « en clair »", async () => {
    const { db } = await device();
    await shown(db);
    expect(screen.getByText("Jamais : exporte tes données pour les mettre à l'abri.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Exporter mes données" }));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    const [name, text] = download.mock.calls[0] as [string, string];
    expect(name).toBe("agendo-2026-12-03.json");
    expect(JSON.parse(text)).toMatchObject({ format: "agendo-backup", formatVersion: 2 });
    expect(toast()).toHaveTextContent("Sauvegarde exportée : agendo-2026-12-03.json");
    expect(screen.getByRole("heading", { name: "À savoir sur ce fichier" })).toBeInTheDocument();
    expect(screen.getByText(/n'est pas chiffré/)).toBeInTheDocument();
    expect(await screen.findByText(/^Le \d\d\.\d\d\.\d{4} à \d\d:\d\d$/)).toBeInTheDocument();
    expect((await db.repositories.settings.get())?.lastBackupAt).toBeDefined();
  });

  it("incohérences dans les données : signalées après l'export, le fichier est quand même donné", async () => {
    const { db, ids } = await device();
    const grade = ids.grades[0] as { id: Id };
    await db.ctx.db.table("grades").put({ ...grade, ...(await db.repositories.grades.get(grade.id)), periodId: "00000000-0000-4000-8000-0000000fffff" });
    await shown(db);
    await userEvent.click(screen.getByRole("button", { name: "Exporter mes données" }));
    expect(await screen.findByText(/contiennent 1 incohérence/)).toBeInTheDocument();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("export impossible : message, rien n'a changé ; date non notée : le fichier est quand même donné", async () => {
    const { db } = await device();
    await shown(db);
    const exporting = vi.spyOn(db, "exportBackup").mockRejectedValueOnce(new Error("panne"));
    await userEvent.click(screen.getByRole("button", { name: "Exporter mes données" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("L'export n'a pas pu être fait.");
    expect(download).not.toHaveBeenCalled();
    exporting.mockRestore();

    const save = vi.spyOn(db.repositories.settings, "save").mockRejectedValueOnce(new RepositoryError("storageFull", "plein"));
    await userEvent.click(screen.getByRole("button", { name: "Exporter mes données" }));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(save).toHaveBeenCalled();
  });

  it("dernier export de plus de 30 jours : signalé", async () => {
    const { db } = await device();
    const settings = await db.repositories.settings.get();
    await db.repositories.settings.save({ language: "fr", theme: "auto", currentYearId: settings?.currentYearId, lastBackupAt: "2026-10-01T08:00:00.000Z" } as never);
    await shown(db);
    expect(screen.getByText("Plus de 30 jours : pense à exporter de nouveau.")).toBeInTheDocument();
  });
});

describe("Restaurer : fichier refusé, rien n'est modifié", () => {
  it("fichier abîmé ou incompatible : message clair, aucune fenêtre, données intactes", async () => {
    const { db } = await device();
    const before = await db.readDataset();
    await shown(db);
    await chooseFile(new File(["{ pas du json"], "abime.json", { type: "application/json" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce fichier est abîmé ou n'est pas une sauvegarde Agendo. Rien n'a été modifié.");
    await chooseFile(await otherDeviceFile((file) => Object.assign(file, { formatVersion: 99 })));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("version plus récente"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await db.readDataset()).toEqual(before);
  });

  it("lecture des données actuelles impossible pendant la préparation : message, rien n'est modifié", async () => {
    const { db } = await device();
    await shown(db);
    const file = await otherDeviceFile();
    vi.spyOn(db, "exportBackup").mockRejectedValueOnce(new Error("panne"));
    await chooseFile(file);
    expect(await screen.findByRole("alert")).toHaveTextContent("La restauration a échoué. Rien n'a été modifié.");
  });

  it("« Choisir un fichier de sauvegarde » ouvre le sélecteur de fichiers de l'appareil", async () => {
    const { db } = await device();
    await shown(db);
    const input = screen.getByLabelText("Fichier de sauvegarde") as HTMLInputElement;
    expect(input).toHaveAttribute("accept", "application/json,.json");
    const click = vi.spyOn(input, "click").mockImplementation(() => undefined);
    await userEvent.click(screen.getByRole("button", { name: "Choisir un fichier de sauvegarde" }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("aucun fichier choisi : rien ne se passe", async () => {
    const { db } = await device();
    await shown(db);
    await act(async () => {
      screen.getByLabelText("Fichier de sauvegarde").dispatchEvent(new Event("change", { bubbles: true }));
      await Promise.resolve();
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Restaurer : aperçu, confirmation, annulation", () => {
  it("aperçu clair → annuler ne change rien → confirmer remplace → « Annuler la restauration » rend les données d'avant", async () => {
    const { db } = await device();
    // Données propres à cet appareil, qui doivent pouvoir revenir
    const extra = await db.repositories.subjects.create({ customName: "Japonais", color: "#A78BFA", icon: "🗾", countsInGeneralAverage: false } as never);
    const before = await db.readDataset();
    await shown(db);
    await chooseFile(await otherDeviceFile());

    const sheet = await screen.findByRole("dialog", { name: "Avant de restaurer" });
    expect(within(sheet).getByText("Fichier : agendo-2026-11-20.json")).toBeInTheDocument();
    expect(within(sheet).getByText(/^Exporté le 20\.11\.2026 à \d\d:30$/)).toBeInTheDocument();
    expect(within(sheet).getByText(/^Données de : Léa · .*Chavanne/)).toBeInTheDocument();
    expect(within(sheet).getByText("Format de sauvegarde : version 2")).toBeInTheDocument();
    const table = within(sheet).getByRole("table", { name: "Ce qui va changer" });
    expect(within(table).getByRole("row", { name: "Matières 3 4" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: "Notes 3 3" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: "Devoirs 2 2" })).toBeInTheDocument();
    expect(within(sheet).getByText("Corbeille : 1 élément(s) dans le fichier, 1 sur cet appareil.")).toBeInTheDocument();
    expect(within(sheet).getByText(/Toutes les données actuelles de cet appareil seront remplacées/)).toBeInTheDocument();
    expect(within(sheet).getByText(/garde une copie de sécurité de tes données actuelles/)).toBeInTheDocument();
    expect(within(sheet).getByText(/rien n'est modifié\.$/)).toBeInTheDocument();

    // Copie des données actuelles, proposée avant de les remplacer
    await userEvent.click(within(sheet).getByRole("button", { name: "Télécharger d'abord mes données actuelles" }));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(JSON.parse(download.mock.calls[0]?.[1] as string)).toMatchObject({ content: { subjects: expect.arrayContaining([expect.objectContaining({ id: extra.id })]) as unknown } });

    await userEvent.click(within(sheet).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect((await db.readDataset()).subjects).toEqual((before.subjects));

    await chooseFile(await otherDeviceFile());
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remplacer mes données" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast()).toHaveTextContent("Sauvegarde restaurée.");
    const undoCard = screen.getByRole("region", { name: "Restauration terminée" });
    expect((await db.readDataset()).subjects.map((s) => s.id)).not.toContain(extra.id);
    expect(await screen.findByText(/avant une restauration de fichier/)).toBeInTheDocument();

    await userEvent.click(within(undoCard).getByRole("button", { name: "Annuler la restauration" }));
    await waitFor(() => expect(toast()).toHaveTextContent("Restauration annulée : tes données d'avant sont revenues."));
    expect(screen.queryByRole("region", { name: "Restauration terminée" })).not.toBeInTheDocument();
    const after = await db.readDataset();
    expect(after.subjects).toEqual(before.subjects);
    expect(after.grades).toEqual(before.grades);
    expect(after.homework).toEqual(before.homework);
  });

  it("« Annuler » dans le message ; annulation impossible : message, rien ne change", async () => {
    const { db } = await device();
    await shown(db);
    await chooseFile(await otherDeviceFile());
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remplacer mes données" }));
    await waitFor(() => expect(toast()).toHaveTextContent("Sauvegarde restaurée."));
    const restored = await db.readDataset();
    const failing = vi.spyOn(db, "restoreSnapshot").mockRejectedValueOnce(new RepositoryError("notFound", "x"));
    await userEvent.click(within(toast()).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(toast()).toHaveTextContent("Cette copie de sécurité n'existe plus"));
    expect(await db.readDataset()).toEqual(restored);
    failing.mockRestore();
    // La carte reste : on peut réessayer
    expect(screen.getByRole("region", { name: "Restauration terminée" })).toBeInTheDocument();
  });

  it("appareil vide, fichier sans configuration : l'aperçu le dit ; pas de téléchargement proposé", async () => {
    const db = await openReady(testEnv());
    await shown(db);
    await chooseFile(await otherDeviceFile((file) => Object.assign(file.content, { profile: [] })));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Cet appareil ne contient encore aucune donnée : rien ne sera perdu.")).toBeInTheDocument();
    expect(within(sheet).getByText(/ne contient pas de configuration/)).toBeInTheDocument();
    expect(within(sheet).queryByText(/^Données de/)).not.toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: "Télécharger d'abord mes données actuelles" })).not.toBeInTheDocument();
  });

  it("incohérences : il faut cocher l'accord avant de pouvoir restaurer", async () => {
    const { db } = await device();
    await shown(db);
    await chooseFile(
      await otherDeviceFile((file) => {
        const grades = file.content["grades"] as Array<{ periodId: string }>;
        (grades[0] as { periodId: string }).periodId = "00000000-0000-4000-8000-0000000fffff";
      }),
    );
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText(/contient 1 incohérence/)).toBeInTheDocument();
    const confirm = within(sheet).getByRole("button", { name: "Remplacer mes données" });
    expect(confirm).toBeDisabled();
    await userEvent.click(within(sheet).getByRole("checkbox", { name: "J'ai compris : restaurer quand même avec 1 incohérence(s)" }));
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(toast()).toHaveTextContent("Sauvegarde restaurée."));
  });

  it("échec pendant la restauration (place pleine) : message dans l'aperçu, données intactes, on peut réessayer", async () => {
    const { db } = await device();
    const before = await db.readDataset();
    await shown(db);
    await chooseFile(await otherDeviceFile());
    const sheet = await screen.findByRole("dialog");
    const grades = db.ctx.db.table("grades");
    const spy = vi.spyOn(grades, "bulkAdd").mockRejectedValueOnce(new DOMException("plein", "QuotaExceededError"));
    await userEvent.click(within(sheet).getByRole("button", { name: "Remplacer mes données" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Plus assez de place sur l'appareil : la restauration est annulée. Rien n'a été modifié.");
    spy.mockRestore();
    expect(await db.readDataset()).toEqual(before);
    expect(await db.listSnapshots()).toEqual([]);
    expect(within(sheet).getByRole("button", { name: "Remplacer mes données" })).toBeEnabled();
  });

  it("téléchargement des données actuelles impossible : message", async () => {
    const { db } = await device();
    await shown(db);
    await chooseFile(await otherDeviceFile());
    const sheet = await screen.findByRole("dialog");
    vi.spyOn(db, "exportBackup").mockRejectedValueOnce(new Error("panne"));
    await userEvent.click(within(sheet).getByRole("button", { name: "Télécharger d'abord mes données actuelles" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("L'export n'a pas pu être fait.");
  });
});

describe("Copies de sécurité", () => {
  it("liste ; « Remettre ces données » après confirmation ; « Annuler » ensuite", async () => {
    const { db } = await device();
    // Une restauration crée une copie des données d'avant
    await db.importBackup((await otherDeviceBackup()).content as never);
    const restored = await db.readDataset();
    await shown(db);
    expect(screen.getByText("avant une restauration de fichier")).toBeInTheDocument();
    expect(screen.getByText("3 matière(s) · 2 période(s) · 2 cours · 2 devoir(s) · 3 note(s)")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^Remettre ces données : copie du/ }));
    const confirm = screen.getByRole("alertdialog", { name: "Remettre cette copie ?" });
    expect(confirm).toHaveTextContent(/Tes données actuelles seront remplacées/);
    await userEvent.click(within(confirm).getByRole("button", { name: "Annuler" }));
    expect(await db.readDataset()).toEqual(restored);

    await userEvent.click(screen.getByRole("button", { name: /^Remettre ces données : copie du/ }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remettre ces données" }));
    await waitFor(() => expect(toast()).toHaveTextContent("Copie remise en place."));
    expect(await screen.findByText("avant le retour à une copie")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Restauration terminée" })).toBeInTheDocument();
    await userEvent.click(within(toast()).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(toast()).toHaveTextContent("Restauration annulée"));
    expect((await db.readDataset()).subjects).toEqual(restored.subjects);
  });

  it("copie disparue entre-temps : message, rien ne change ; copie d'une ancienne structure : non restaurable", async () => {
    const { db } = await device();
    await db.importBackup((await otherDeviceBackup()).content as never);
    await db.ctx.db.snapshots.add({ id: "old", createdAt: "2026-01-01T08:00:00.000Z", reason: "migration", fromVersion: 0, toVersion: 1, tables: {} });
    const now = await db.readDataset();
    await shown(db);
    expect(screen.getByText("Ancienne structure : récupérable seulement par l'export brut.")).toBeInTheDocument();
    expect(screen.getByText("Aucune donnée")).toBeInTheDocument();
    vi.spyOn(db, "restoreSnapshot").mockRejectedValueOnce(new RepositoryError("notFound", "x"));
    await userEvent.click(screen.getByRole("button", { name: /^Remettre ces données : copie du/ }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remettre ces données" }));
    await waitFor(() => expect(toast()).toHaveTextContent("n'existe plus"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(await db.readDataset()).toEqual(now);
  });

  it("aucune copie", async () => {
    const { db } = await device();
    await shown(db);
    expect(screen.getByText("Aucune copie pour l'instant.")).toBeInTheDocument();
  });
});

describe("Protection du stockage", () => {
  const card = () => screen.getByRole("heading", { name: "Protection du stockage" }).parentElement as HTMLElement;

  it("déjà activée : dit simplement, sans bouton", async () => {
    const { db } = await device();
    await shown(db);
    expect(await screen.findByText(/Activée : le navigateur s'engage/)).toBeInTheDocument();
    expect(within(card()).queryByRole("button")).not.toBeInTheDocument();
  });

  it("pas activée → demande acceptée", async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    stubStorage({ persisted: () => Promise.resolve(false), persist });
    const { db } = await device();
    await shown(db);
    await userEvent.click(await screen.findByRole("button", { name: "Demander la protection" }));
    expect(persist).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(toast()).toHaveTextContent("Protection du stockage activée."));
    expect(screen.getByText(/Activée : le navigateur s'engage/)).toBeInTheDocument();
  });

  it("pas activée → demande refusée : conseil d'exporter", async () => {
    stubStorage({ persisted: () => Promise.resolve(false), persist: () => Promise.resolve(false) });
    const { db } = await device();
    await shown(db);
    expect(await screen.findByText(/Pas activée/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Demander la protection" }));
    await waitFor(() => expect(toast()).toHaveTextContent("Le navigateur a refusé pour l'instant"));
  });

  it("navigateur qui ne dit rien et ne propose pas la protection", async () => {
    stubStorage(undefined);
    const { db } = await device();
    await shown(db);
    expect(await screen.findByText(/Ce navigateur n'indique pas/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Demander la protection" }));
    await waitFor(() => expect(toast()).toHaveTextContent("Ce navigateur ne propose pas cette protection."));
  });

  it("écran quitté avant la réponse du navigateur : rien n'est mis à jour", async () => {
    let answer: (value: boolean) => void = () => undefined;
    stubStorage({ persisted: () => new Promise<boolean>((resolve) => (answer = resolve)) });
    const { db } = await device();
    const { unmount } = renderWith(Promise.resolve(db));
    await screen.findByRole("button", { name: "Exporter mes données" });
    unmount();
    await act(async () => {
      answer(true);
      await Promise.resolve();
    });
  });
});
