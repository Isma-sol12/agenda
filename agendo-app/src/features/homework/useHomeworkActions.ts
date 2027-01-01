/* =========================================================
   Actions sur un devoir, avec leurs messages et « Annuler » :
   partagées par l'onglet Devoirs et Aujourd'hui.
   ========================================================= */
import { useState } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { Id } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import { t } from "../../i18n";
import { useToast } from "../../ui/components/Toast";
import { restoreHomework, setHomeworkDone, undoDone, type DoneChange } from "./actions";
import { homeworkErrorMessage } from "./homework-form";
import { excerpt } from "./homework-text";
import type { SavedKind } from "./HomeworkForm";

export function useHomeworkActions(db: ReadyDatabase) {
  const [busy, setBusy] = useState<ReadonlySet<Id>>(new Set());
  const toast = useToast();

  async function toggle(homework: Homework, done: boolean) {
    setBusy((b) => new Set(b).add(homework.id));
    let change: DoneChange;
    try {
      change = await setHomeworkDone(db, homework, done);
    } catch (error) {
      toast.show(homeworkErrorMessage(error));
      return;
    } finally {
      setBusy((b) => {
        const next = new Set(b);
        next.delete(homework.id);
        return next;
      });
    }
    toast.show(t(done ? "homework.toast.done" : "homework.toast.todo", { text: excerpt(homework.text) }), {
      action: {
        label: t("common.undo"),
        onAction: async () => {
          try {
            await undoDone(db, change);
          } catch (error) {
            toast.show(homeworkErrorMessage(error));
          }
        },
      },
    });
  }

  function saved(homework: Homework, kind: SavedKind) {
    toast.show(t(kind === "added" ? "homework.toast.added" : "homework.toast.updated", { text: excerpt(homework.text) }));
  }

  function deleted(homework: Homework) {
    toast.show(t("homework.toast.deleted", { text: excerpt(homework.text) }), {
      action: {
        label: t("common.undo"),
        onAction: async () => {
          try {
            await restoreHomework(db, homework.id);
          } catch (error) {
            toast.show(homeworkErrorMessage(error));
          }
        },
      },
    });
  }

  return { busy, toggle, saved, deleted };
}
