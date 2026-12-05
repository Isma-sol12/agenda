/* Pastille de l'onglet Devoirs : nombre en direct (écritures, minuit), jamais inventé */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { must } from "../../../tests/fixtures/domain";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { ClockProvider } from "../../app/clock";
import { DatabaseProvider } from "../../app/database";
import type { OpenResult } from "../../db/open";
import type { LocalDate } from "../../domain/schemas/common";
import { addHomework, setHomeworkDone } from "./actions";
import { useHomeworkBadge } from "./useHomeworkBadge";

const d = (s: string) => s as LocalDate;

afterEach(() => {
  vi.restoreAllMocks();
});

function Count() {
  return <output data-testid="count">{useHomeworkBadge()}</output>;
}

function renderWith(opening: Promise<OpenResult>, now: () => Date) {
  render(
    <DatabaseProvider opening={opening}>
      <ClockProvider now={now}>
        <Count />
      </ClockProvider>
    </DatabaseProvider>,
  );
}

const count = () => screen.getByTestId("count").textContent;

describe("pastille de l'onglet Devoirs", () => {
  it("base en ouverture ou en mode secours : 0 (rien n'est inventé)", async () => {
    renderWith(new Promise(() => undefined), () => new Date(2026, 11, 3, 10));
    expect(count()).toBe("0");
  });
  it("mode secours : 0", async () => {
    renderWith(Promise.resolve<OpenResult>({ status: "rescue", reason: "openFailed", message: "x", exportRawData: () => Promise.resolve(undefined), reset: () => Promise.resolve() }), () => new Date(2026, 11, 3, 10));
    await act(async () => undefined);
    expect(count()).toBe("0");
  });
  it("lecture impossible : 0", async () => {
    const db = await openReady(testEnv());
    vi.spyOn(db, "readDataset").mockRejectedValue(new Error("lecture"));
    renderWith(Promise.resolve(db), () => new Date(2026, 11, 3, 10));
    await act(async () => undefined);
    expect(count()).toBe("0");
  });
  it("en retard + aujourd'hui, non terminés ; suit les écritures (fait, ajout) et minuit", async () => {
    const db = await openReady(testEnv());
    const ids = await fillSchoolYear(db); // devoirs du 07.12 et du 08.12
    const late = await addHomework(db, { subjectId: ids.maths.id, text: "En retard", dueDate: d("2026-12-01"), priority: 2 });
    await addHomework(db, { subjectId: ids.french.id, text: "Aujourd'hui", dueDate: d("2026-12-03"), priority: 2 });
    let now = new Date(2026, 11, 3, 23, 59);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    renderWith(Promise.resolve(db), () => now);
    await waitFor(() => expect(count()).toBe("2"));
    await act(async () => {
      await setHomeworkDone(db, late, true);
    });
    await waitFor(() => expect(count()).toBe("1"));
    await act(async () => {
      await addHomework(db, { subjectId: ids.maths.id, text: "Ajouté", dueDate: d("2026-12-02"), priority: 1 });
    });
    await waitFor(() => expect(count()).toBe("2"));
    // Lundi 7 : le devoir du 07.12 s'ajoute (le 08.12 pas encore)
    now = new Date(2026, 11, 7, 0, 0);
    act(() => {
      fireEvent.focus(window);
    });
    await waitFor(() => expect(count()).toBe("3"));
    expect(must(await db.repositories.homework.get(late.id)).doneAt).toBeDefined();
  });
});
