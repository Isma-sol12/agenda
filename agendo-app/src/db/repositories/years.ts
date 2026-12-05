/* =========================================================
   Dépôt des années scolaires (plusieurs années gardées pour l'historique)

   savePlan() enregistre une année ET toutes ses périodes en une seule
   transaction, avec un contrôle d'intégrité sur l'état FINAL (et non
   après chaque période) : on peut ainsi décaler des dates ou changer le
   nombre de périodes sans passer par un état intermédiaire refusé.
   - Une période gardée conserve son identifiant, donc ses notes.
   - Une période retirée est supprimée doucement (journal), sauf si elle
     a des notes : tout est alors refusé (code « inUse »), rien n'est écrit.
   ========================================================= */
import type { AcademicPeriod, AcademicYear } from "../../domain/schemas/academic";
import type { Id, LocalDate } from "../../domain/schemas/common";
import type { Dataset } from "../../domain/dataset";
import { newId } from "../../domain/ids";
import { planDeletion } from "../../domain/deletion";
import { nextStamp, write, type DbContext } from "../context";
import { guardIntegrity, loadDataset, withRecord } from "../dataset-io";
import { RepositoryError } from "../errors";
import type { DeletionLogEntry, StoredRecord } from "../schema";
import { SyncedRepository, assertNoSyncKeys, canonical, compareText, revise, stripUndefined, validateRecord } from "./base";

export interface PeriodPlan {
  /** Absent : nouvelle période. */
  id?: Id | undefined;
  label?: string | undefined;
  start: LocalDate;
  end: LocalDate;
  /** Absent : poids gardé (période existante) ou 1 (nouvelle période). */
  weight?: number | undefined;
}

export interface YearPlan {
  /** Absent : nouvelle année. */
  id?: Id | undefined;
  label: string;
  start: LocalDate;
  end: LocalDate;
  /** Dans l'ordre chronologique ; l'ordre (1, 2, 3…) en découle. Au moins une. */
  periods: PeriodPlan[];
}

export interface YearPlanResult {
  year: AcademicYear;
  periods: AcademicPeriod[];
  /** Périodes retirées (supprimées doucement, sans notes). */
  removed: Id[];
}

export class YearsRepository extends SyncedRepository<"years"> {
  constructor(ctx: DbContext) {
    super(ctx, "years");
  }

  /** Années actives, de la plus ancienne à la plus récente. */
  async listChronological(): Promise<AcademicYear[]> {
    return (await this.list()).sort((a, b) => compareText(a.start, b.start));
  }

  /** Crée ou modifie une année et toutes ses périodes, tout ou rien. */
  savePlan(plan: YearPlan): Promise<YearPlanResult> {
    return write(this.ctx, async () => {
      // L'identifiant désigne ce qu'on modifie ; les autres champs de suivi restent gérés par la base
      for (const part of [plan, ...plan.periods]) {
        const rest = { ...part };
        Reflect.deleteProperty(rest, "id");
        assertNoSyncKeys(rest);
      }
      if (plan.periods.length === 0) throw new RepositoryError("validation", "Une année a au moins une période");
      const before = await loadDataset(this.ctx.db);
      const stamp = await nextStamp(this.ctx);
      let after: Dataset = before;
      const changed: Array<{ table: "years" | "periods"; record: { id: string } }> = [];

      // Année
      const yearFields = { label: plan.label, start: plan.start, end: plan.end };
      let year: AcademicYear;
      if (plan.id === undefined) {
        year = validateRecord<AcademicYear>("years", { ...yearFields, id: newId(), createdAt: stamp, updatedAt: stamp, rev: 1, updatedBy: this.ctx.deviceId });
        changed.push({ table: "years", record: year });
      } else {
        const current = await this.current(plan.id, {});
        year = current;
        const merged = { ...current, ...yearFields };
        if (canonical(merged) !== canonical(current)) {
          year = validateRecord<AcademicYear>("years", revise(this.ctx, merged, stamp));
          changed.push({ table: "years", record: year });
        }
      }
      after = withRecord(after, "years", year);

      // Périodes gardées ou nouvelles, numérotées dans l'ordre donné
      const existing = before.periods.filter((p) => p.yearId === year.id && p.deletedAt === undefined);
      const periods: AcademicPeriod[] = [];
      plan.periods.forEach((p, index) => {
        const fields = stripUndefined({ yearId: year.id, order: index + 1, label: p.label, start: p.start, end: p.end });
        const current = p.id === undefined ? undefined : existing.find((e) => e.id === p.id);
        if (p.id !== undefined && current === undefined) throw new RepositoryError("notFound", "Période introuvable dans cette année", p.id);
        let record: AcademicPeriod;
        if (current === undefined) {
          record = validateRecord<AcademicPeriod>("periods", { ...fields, weight: p.weight ?? 100, id: newId(), createdAt: stamp, updatedAt: stamp, rev: 1, updatedBy: this.ctx.deviceId });
          changed.push({ table: "periods", record });
        } else {
          const kept = { ...current };
          Reflect.deleteProperty(kept, "label"); // libellé effacé s'il n'est plus fourni
          const merged = { ...kept, ...fields, weight: p.weight ?? current.weight };
          record = current;
          if (canonical(merged) !== canonical(current)) {
            record = validateRecord<AcademicPeriod>("periods", revise(this.ctx, merged, stamp));
            changed.push({ table: "periods", record });
          }
        }
        after = withRecord(after, "periods", record);
        periods.push(record);
      });

      // Périodes retirées : jamais si elles ont des notes
      const keptIds = new Set(periods.map((p) => p.id));
      const removedPeriods = existing.filter((p) => !keptIds.has(p.id));
      const blocked = removedPeriods.filter((p) => planDeletion(before, { collection: "periods", id: p.id }).kind === "blocked");
      if (blocked.length > 0) {
        throw new RepositoryError("inUse", "Une période qui a des notes ne peut pas être retirée", blocked.map((p) => p.id));
      }
      const batchId = newId();
      const log: DeletionLogEntry[] = [];
      for (const p of removedPeriods) {
        const record = validateRecord<AcademicPeriod>("periods", { ...revise(this.ctx, p, stamp), deletedAt: stamp });
        after = withRecord(after, "periods", record);
        changed.push({ table: "periods", record });
        log.push({ id: newId(), batchId, kind: "softDelete", collection: "periods", recordId: p.id, rootId: p.id, at: stamp });
      }

      guardIntegrity(before, after);
      for (const { table, record } of changed) await this.ctx.db.table(table).put(record as unknown as StoredRecord);
      if (log.length > 0) await this.ctx.db.deletionLog.bulkAdd(log);
      return { year, periods, removed: removedPeriods.map((p) => p.id) };
    });
  }
}
