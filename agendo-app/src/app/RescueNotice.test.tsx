/* Tests du message de mode secours et du téléchargement des données brutes */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RescueMode } from "../db/open";
import type { RawExport } from "../db/rescue";
import { RescueNotice } from "./RescueNotice";
import { downloadText } from "./download";

const raw: RawExport = { format: "agendo-raw-export", databaseName: "agendo", idbVersion: 20, exportedAt: "2026-12-03T10:00:00.000Z", stores: { subjects: { keys: ["a"], values: [{ id: "a" }] } } };
const rescue = (reason: RescueMode["reason"], exportRawData: RescueMode["exportRawData"] = () => Promise.resolve(raw)): RescueMode => ({
  status: "rescue",
  reason,
  message: "détail technique",
  exportRawData,
  reset: () => Promise.resolve(),
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("RescueNotice", () => {
  it.each([
    ["openFailed", "abîmées ou illisibles"],
    ["newerVersion", "version plus récente"],
    ["migrationFailed", "intactes"],
  ] as const)("%s : message clair et export brut proposé", async (reason, text) => {
    const download = vi.fn();
    render(<RescueNotice rescue={rescue(reason)} download={download} />);
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    await userEvent.click(screen.getByRole("button", { name: "Télécharger les données brutes" }));
    expect(download).toHaveBeenCalledWith("agendo-brut-2026-12-03.json", JSON.stringify(raw));
    expect(await screen.findByText(/Garde ce fichier/)).toBeInTheDocument();
  });
  it("stockage désactivé : explication, pas de bouton (rien à exporter)", () => {
    render(<RescueNotice rescue={rescue("unavailable")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("navigation privée");
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("aucune donnée, ou lecture impossible : message, aucun fichier", async () => {
    const download = vi.fn();
    const { unmount } = render(<RescueNotice rescue={rescue("openFailed", () => Promise.resolve(undefined))} download={download} />);
    await userEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Aucune donnée à télécharger sur cet appareil.")).toBeInTheDocument();
    unmount();
    render(<RescueNotice rescue={rescue("openFailed", () => Promise.reject(new Error("illisible")))} download={download} />);
    await userEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Aucune donnée à télécharger sur cet appareil.")).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
  });
});

describe("downloadText", () => {
  it("fichier créé sur l'appareil, lien cliqué puis retiré, adresse libérée ensuite", () => {
    vi.useFakeTimers();
    const create = vi.fn(() => "blob:agendo/1");
    const revoke = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    downloadText("agendo.json", "{}");
    expect(create).toHaveBeenCalledWith(expect.any(Blob));
    expect(clicked[0]).toMatchObject({ download: "agendo.json", rel: "noopener" });
    expect(clicked[0]?.getAttribute("href")).toBe("blob:agendo/1");
    expect(document.querySelector("a[download]")).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(revoke).toHaveBeenCalledWith("blob:agendo/1");
    vi.unstubAllGlobals();
  });
});
