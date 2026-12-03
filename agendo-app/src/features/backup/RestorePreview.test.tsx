/* Aperçu avant restauration : cas rares (fichier converti d'un ancien format, place insuffisante) */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { sampleBackup } from "../../../tests/fixtures/backup";
import { countContent } from "../../domain/backup";
import type { PreparedRestore } from "./actions";
import { RestorePreview } from "./RestorePreview";

function prepared(overrides: Partial<PreparedRestore["preview"]> = {}, room: PreparedRestore["room"] = "ok"): PreparedRestore {
  const { file, content } = sampleBackup();
  const counts = countContent(content);
  return {
    fileName: "ancien.json",
    parsed: { ok: true, backup: file, integrityIssues: [], sourceFormatVersion: 1 },
    preview: { exportedAt: file.exportedAt, formatVersion: 2, sourceFormatVersion: 1, incoming: counts, current: counts, hasProfile: true, hasSettings: true, replacesData: true, integrityIssues: [], ...overrides },
    warnings: [{ code: "replacesData" }],
    room,
    profile: { ...content.profile[0], firstName: undefined, schoolKey: undefined, customSchoolName: "Mon école" } as never,
  };
}

describe("aperçu : cas rares", () => {
  it("fichier converti d'un ancien format ; place peut-être insuffisante ; profil sans prénom", () => {
    render(<RestorePreview prepared={prepared({}, "insufficient")} onCancel={vi.fn()} onConfirm={vi.fn()} onDownloadCurrent={vi.fn(() => Promise.resolve())} />);
    expect(screen.getByText("Format de sauvegarde : version 1, converti en version 2")).toBeInTheDocument();
    expect(screen.getByText(/Il ne reste peut-être pas assez de place/)).toBeInTheDocument();
    expect(screen.getByText("Données de : Mon école")).toBeInTheDocument();
    // Ouverture en haut : le focus est sur le début de l'aperçu, pas sur un bouton du bas
    expect(document.activeElement).toBe(screen.getByText("Fichier : ancien.json").closest("ul"));
  });
});
