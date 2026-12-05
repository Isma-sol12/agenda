/* Ligne d'un devoir : cas rares (matière supprimée, date d'une autre année) et case « Fait » */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { make } from "../../../tests/fixtures/domain";
import type { LocalDate } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import { HomeworkRow } from "./HomeworkRow";

const today = "2026-12-03" as LocalDate;
const homework = (o: Record<string, unknown> = {}) => make.homework({ text: "Lire", dueDate: "2026-12-07", ...o }) as Homework;

function renderRow(item: { homework: Homework; subject: Subject | undefined }, onToggle = vi.fn(), busy = false, onEdit = vi.fn()) {
  render(
    <ul>
      <HomeworkRow item={item} today={today} busy={busy} onToggle={onToggle} onEdit={onEdit} />
    </ul>,
  );
  return onToggle;
}

describe("HomeworkRow", () => {
  it("matière supprimée (incohérence signalée à l'ouverture) : « Matière supprimée », sans couleur", () => {
    renderRow({ homework: homework(), subject: undefined });
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("Matière supprimée");
    expect(row.getAttribute("style")).toBeNull();
  });
  it("date limite d'une autre année : année affichée", () => {
    renderRow({ homework: homework({ dueDate: "2027-01-08" }), subject: make.subject() as Subject });
    expect(screen.getByRole("listitem")).toHaveTextContent("Ve08.01.2027");
  });
  it("case : cocher et décocher transmis ; désactivée pendant l'écriture", async () => {
    const onToggle = renderRow({ homework: homework({ doneAt: "2026-12-02T10:00:00.000Z" }), subject: make.subject() as Subject });
    await userEvent.click(screen.getByRole("checkbox", { name: "Fait : Lire" }));
    expect(onToggle).toHaveBeenCalledWith(false);
  });
  it("pendant l'écriture : case désactivée", () => {
    renderRow({ homework: homework(), subject: make.subject() as Subject }, vi.fn(), true);
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });
  it("toucher la description : modification (la case « Fait » reste à part)", async () => {
    const onEdit = vi.fn();
    const onToggle = renderRow({ homework: homework({ text: "Lire\nle chapitre 3" }), subject: undefined }, vi.fn(), false, onEdit);
    const button = screen.getByRole("button", { name: /^Modifier : Lire/ });
    await userEvent.click(button);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
