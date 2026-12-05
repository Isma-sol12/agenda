/* Rappel d'export (étape 3.2) : après 30 jours, sur tous les onglets sauf Sauvegarde ; « Plus tard » */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import type { OpenResult, ReadyDatabase } from "../../db/open";
import type { Timestamp } from "../../domain/schemas/common";
import { BACKUP_PATH, BackupReminder } from "./BackupReminder";

const SETUP_AT = "2026-09-01T08:00:00.000Z" as Timestamp;

function renderAt(opening: Promise<OpenResult>, now: string, path = "/subjects") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DatabaseProvider opening={opening}>
        <ClockProvider now={() => new Date(now)}>
          <BackupReminder />
          <Routes>
            <Route path="/subjects" element={<p>Onglet Matières</p>} />
            <Route path={BACKUP_PATH} element={<p>Écran Sauvegarde</p>} />
          </Routes>
        </ClockProvider>
      </DatabaseProvider>
    </MemoryRouter>,
  );
}

async function device(lastBackupAt?: string): Promise<ReadyDatabase> {
  const db = await openReady(testEnv());
  await fillSchoolYear(db, SETUP_AT);
  if (lastBackupAt !== undefined) {
    const settings = await db.repositories.settings.get();
    await db.repositories.settings.save({ language: "fr", theme: "auto", currentYearId: settings?.currentYearId, lastBackupAt } as never);
  }
  return db;
}

const reminder = () => screen.queryByRole("region", { name: "Rappel de sauvegarde" });

describe("rappel d'export", () => {
  it("jamais exporté, configuré il y a plus de 30 jours : rappel ; « Exporter maintenant » ouvre Sauvegarde, où il n'est plus affiché", async () => {
    renderAt(Promise.resolve(await device()), "2026-10-05T08:00:00.000Z");
    expect(await screen.findByText("Tu n'as encore jamais exporté tes données.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Exporter maintenant" }));
    expect(screen.getByText("Écran Sauvegarde")).toBeInTheDocument();
    expect(reminder()).not.toBeInTheDocument();
  });

  it("dernier export de plus de 30 jours : date au format suisse ; « Plus tard » le cache", async () => {
    renderAt(Promise.resolve(await device("2026-10-01T08:00:00.000Z")), "2026-11-02T08:00:00.000Z");
    expect(await screen.findByText("Ton dernier export date du 01.10.2026.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(reminder()).not.toBeInTheDocument();
    expect(screen.getByText("Onglet Matières")).toBeInTheDocument();
  });

  it("pas encore 30 jours : rien", async () => {
    renderAt(Promise.resolve(await device("2026-10-01T08:00:00.000Z")), "2026-10-30T08:00:00.000Z");
    await screen.findByText("Onglet Matières");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reminder()).not.toBeInTheDocument();
  });

  it("base en ouverture ou en mode secours : rien", () => {
    const { unmount } = renderAt(new Promise(() => undefined), "2026-12-03T08:00:00.000Z");
    expect(reminder()).not.toBeInTheDocument();
    unmount();
    const rescue = { status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() } as const;
    renderAt(Promise.resolve(rescue), "2026-12-03T08:00:00.000Z");
    expect(reminder()).not.toBeInTheDocument();
  });
});
