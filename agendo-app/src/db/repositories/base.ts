/* =========================================================
   Dépôt générique d'une collection synchronisable

   Chaque écriture, dans UNE transaction :
   1. relit les données et vérifie les préconditions (existence, révision) ;
   2. remplit les champs de suivi (id, createdAt, updatedAt, rev, updatedBy) ;
   3. valide l'objet complet avec son schéma Zod ;
   4. refuse toute nouvelle incohérence entre collections ;
   5. écrit (et journalise les suppressions).
   Si une étape échoue, rien n'est écrit.

   Les dépôts propres à chaque entité (fichiers voisins) héritent de
   celui-ci et ajoutent leurs lectures par index.
   ========================================================= */
import type { CollectionName, CollectionTypes, Dataset, RecordRef } from "../../domain/dataset";
import { planCourseRelinks, planDeletion, type DetachTrace, type Detachment } from "../../domain/deletion";
import { newId } from "../../domain/ids";
import type { Id, Timestamp } from "../../domain/schemas/common";
import type { Course } from "../../domain/schemas/course";
import { isLive, type SyncFields } from "../../domain/schemas/sync";
import { nextStamp, read, write, type DbContext } from "../context";
import { guardIntegrity, loadDataset, parseStored, readValid, withRecord } from "../dataset-io";
import { RepositoryError } from "../errors";
import { TABLE_SCHEMAS, type DeletionLogEntry, type StoredRecord, type SyncedTableName } from "../schema";

/** Champs gérés uniquement par les dépôts. */
export const SYNC_KEYS = ["id", "createdAt", "updatedAt", "rev", "updatedBy", "deletedAt"] as const;

/** Données fournies par l'interface pour créer un enregistrement. */
export type Draft<T> = Omit<T, (typeof SYNC_KEYS)[number]>;
/** Modification partielle ; une valeur `undefined` efface un champ facultatif. */
export type Patch<T> = { [P in keyof Draft<T>]?: Draft<T>[P] | undefined };

export interface WriteOptions {
  /** Révision lue par l'interface : si l'enregistrement a changé depuis, l'écriture est refusée. */
  expectedRev?: number;
}

export type RemovalResult =
  /** Supprimé (doucement), avec ce qui a suivi en cascade. */
  | { kind: "removed"; batchId: string; softDeleted: RecordRef[]; detached: Detachment[] }
  /** Refusé : des données actives l'utilisent encore. */
  | { kind: "blocked"; canArchive: boolean; dependants: RecordRef[] };

export { compareText } from "../../utils/compare";

/** Copie sans les champs dont la valeur est `undefined` (un champ effacé disparaît vraiment). */
export function stripUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** Représentation stable (clés triées) pour comparer deux enregistrements. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

/** Refuse les champs de suivi fournis par l'appelant. */
export function assertNoSyncKeys(input: object): void {
  const forbidden = SYNC_KEYS.filter((k) => k in input);
  if (forbidden.length > 0) {
    throw new RepositoryError("validation", `Champs gérés par la base : ${forbidden.join(", ")}`, forbidden);
  }
}

/** Valide un enregistrement complet avant écriture. */
export function validateRecord<T>(table: SyncedTableName, value: unknown): T {
  const parsed = TABLE_SCHEMAS[table].safeParse(value);
  if (!parsed.success) throw new RepositoryError("validation", `Données invalides (${table})`, parsed.error.issues);
  return parsed.data as T;
}

/** Nouvelle révision d'un enregistrement existant. */
export function revise<T extends SyncFields>(ctx: DbContext, record: T, stamp: Timestamp): T {
  return { ...record, rev: record.rev + 1, updatedAt: stamp, updatedBy: ctx.deviceId };
}

function findIn(data: Dataset, ref: RecordRef): SyncFields {
  return (data[ref.collection] as SyncFields[]).find((r) => r.id === ref.id) as SyncFields;
}

export class SyncedRepository<K extends CollectionName> {
  constructor(
    protected readonly ctx: DbContext,
    readonly collection: K,
  ) {}

  protected get table() {
    return this.ctx.db.table<StoredRecord, string>(this.collection);
  }

  /** Enregistrement actif, ou undefined (inexistant, supprimé ou illisible). */
  async get(id: Id): Promise<CollectionTypes[K] | undefined> {
    const record = await this.getIncludingDeleted(id);
    return record !== undefined && isLive(record as SyncFields) ? record : undefined;
  }

  /** Enregistrement même supprimé (historique). */
  async getIncludingDeleted(id: Id): Promise<CollectionTypes[K] | undefined> {
    return parseStored<CollectionTypes[K]>(this.collection, await this.table.get(id));
  }

  /** Enregistrements actifs. */
  async list(): Promise<Array<CollectionTypes[K]>> {
    return (await this.listIncludingDeleted()).filter((r) => isLive(r as SyncFields));
  }

  /** Tous les enregistrements valides, supprimés compris. */
  async listIncludingDeleted(): Promise<Array<CollectionTypes[K]>> {
    return (await readValid(this.ctx.db, this.collection)) as Array<CollectionTypes[K]>;
  }

  /** Enregistrements actifs dont l'index vaut la valeur donnée. */
  protected async whereEquals(index: string, value: string | number | Array<string | number>): Promise<Array<CollectionTypes[K]>> {
    return read(this.ctx, async () => {
      const rows = await this.table.where(index).equals(value).toArray();
      return rows
        .map((row) => parseStored<CollectionTypes[K]>(this.collection, row))
        .filter((r): r is CollectionTypes[K] => r !== undefined && isLive(r as SyncFields));
    });
  }

  /** Crée un enregistrement. L'identifiant est tiré au hasard (UUID), sauf s'il est fourni. */
  create(draft: Draft<CollectionTypes[K]>, options: { id?: Id } = {}): Promise<CollectionTypes[K]> {
    return write(this.ctx, async () => {
      assertNoSyncKeys(draft);
      const id = options.id ?? newId();
      if ((await this.table.get(id)) !== undefined) {
        throw new RepositoryError("integrity", "Identifiant déjà utilisé", [{ code: "duplicateId", collection: this.collection, id }]);
      }
      const before = await loadDataset(this.ctx.db);
      const stamp = await nextStamp(this.ctx);
      const record = validateRecord<CollectionTypes[K]>(
        this.collection,
        stripUndefined({ ...draft, id, createdAt: stamp, updatedAt: stamp, rev: 1, updatedBy: this.ctx.deviceId }),
      );
      guardIntegrity(before, withRecord(before, this.collection, record));
      await this.table.add(record as unknown as StoredRecord);
      return record;
    });
  }

  /** Lit un enregistrement actif pour le modifier, avec contrôle de révision. */
  protected async current(id: Id, options: WriteOptions): Promise<CollectionTypes[K] & SyncFields> {
    const current = (await this.getIncludingDeleted(id)) as (CollectionTypes[K] & SyncFields) | undefined;
    if (current === undefined) throw new RepositoryError("notFound", `Introuvable (${this.collection})`, id);
    if (!isLive(current)) throw new RepositoryError("deleted", "Enregistrement supprimé : le restaurer d'abord", id);
    if (options.expectedRev !== undefined && current.rev !== options.expectedRev) {
      throw new RepositoryError("conflict", "Modifié entre-temps : recharger avant d'enregistrer", { expected: options.expectedRev, actual: current.rev });
    }
    return current;
  }

  /** Modifie un enregistrement actif. Sans changement réel, rien n'est écrit. */
  update(id: Id, patch: Patch<CollectionTypes[K]>, options: WriteOptions = {}): Promise<CollectionTypes[K]> {
    return write(this.ctx, async () => {
      assertNoSyncKeys(patch);
      const current = await this.current(id, options);
      const merged = stripUndefined({ ...current, ...patch });
      if (canonical(merged) === canonical(current)) return current;
      const before = await loadDataset(this.ctx.db);
      const stamp = await nextStamp(this.ctx);
      const record = validateRecord<CollectionTypes[K]>(this.collection, revise(this.ctx, merged, stamp));
      guardIntegrity(before, withRecord(before, this.collection, record));
      await this.table.put(record as unknown as StoredRecord);
      return record;
    });
  }

  /**
   * Supprime DOUCEMENT (deletedAt), avec la cascade prévue par le domaine
   * (domain/deletion.ts). Chaque opération est inscrite au journal.
   * Une suppression bloquée ne modifie rien et explique pourquoi.
   */
  remove(id: Id): Promise<RemovalResult> {
    return write(this.ctx, async () => {
      await this.current(id, {});
      const before = await loadDataset(this.ctx.db);
      const plan = planDeletion(before, { collection: this.collection, id });
      if (plan.kind === "blocked") return plan;
      const { softDelete, detach } = plan as Extract<typeof plan, { kind: "allowed" }>;
      const stamp = await nextStamp(this.ctx);
      const batchId = newId();
      const log: DeletionLogEntry[] = [];
      let after = before;
      for (const ref of softDelete) {
        const next = validateRecord<SyncFields>(ref.collection, { ...revise(this.ctx, findIn(after, ref), stamp), deletedAt: stamp });
        after = withRecord(after, ref.collection, next as never);
        log.push({ id: newId(), batchId, kind: "softDelete", collection: ref.collection, recordId: ref.id, rootId: id, at: stamp });
      }
      for (const d of detach) {
        const kept = { ...(findIn(after, d) as SyncFields & Record<string, unknown>) };
        Reflect.deleteProperty(kept, d.field);
        const next = validateRecord<SyncFields>(d.collection, revise(this.ctx, kept, stamp));
        after = withRecord(after, d.collection, next as never);
        log.push({ id: newId(), batchId, kind: "detach", collection: d.collection, recordId: d.id, rootId: id, field: d.field, at: stamp });
      }
      guardIntegrity(before, after);
      for (const entry of log) {
        await this.ctx.db.table(entry.collection).put(findIn(after, { collection: entry.collection as CollectionName, id: entry.recordId as Id }));
      }
      await this.ctx.db.deletionLog.bulkAdd(log);
      return { kind: "removed", batchId, softDeleted: softDelete, detached: detach };
    });
  }

  /**
   * Annule une suppression douce. Si l'enregistrement était la CIBLE d'une
   * suppression en cascade, ce qui a été supprimé avec lui revient aussi.
   * Les champs détachés restent vides, sauf le lien d'un devoir vers un
   * COURS dont on annule la suppression : il est rétabli si le devoir est
   * resté exactement tel que la suppression l'a laissé
   * (domain/deletion.ts, planCourseRelinks). Tout se fait dans UNE
   * transaction : un échec n'enregistre rien. Refusé si cela créerait
   * une incohérence (par exemple un devoir dont la matière est supprimée).
   */
  restore(id: Id): Promise<Array<CollectionTypes[K]>> {
    return write(this.ctx, async () => {
      const target = (await this.getIncludingDeleted(id)) as SyncFields | undefined;
      if (target === undefined) throw new RepositoryError("notFound", `Introuvable (${this.collection})`, id);
      if (isLive(target)) throw new RepositoryError("notDeleted", "Enregistrement déjà actif", id);
      const entries = await this.ctx.db.deletionLog.where("[collection+recordId]").equals([this.collection, id]).toArray();
      const last = entries.filter((e) => e.kind === "softDelete" && e.at === target.deletedAt)[0];
      const refs: RecordRef[] = [{ collection: this.collection, id }];
      const traces: DetachTrace[] = [];
      if (last !== undefined && last.rootId === id) {
        const batch = await this.ctx.db.deletionLog.where("batchId").equals(last.batchId).toArray();
        for (const e of batch) {
          if (e.kind === "softDelete" && e.recordId !== id) refs.push({ collection: e.collection as CollectionName, id: e.recordId as Id });
          if (e.kind === "detach" && e.rootId === id) traces.push(e);
        }
      }
      const before = await loadDataset(this.ctx.db);
      const stamp = await nextStamp(this.ctx);
      const batchId = newId();
      let after = before;
      const restored: Array<[RecordRef, SyncFields]> = [];
      for (const ref of refs) {
        const record = findIn(before, ref);
        // Un élément de la cascade restauré ou modifié depuis n'est pas touché
        if (record.deletedAt !== target.deletedAt) continue;
        const live = { ...record };
        Reflect.deleteProperty(live, "deletedAt");
        const next = validateRecord<SyncFields>(ref.collection, revise(this.ctx, live, stamp));
        after = withRecord(after, ref.collection, next as never);
        restored.push([ref, next]);
        await this.ctx.db.deletionLog.add({ id: newId(), batchId, kind: "restore", collection: ref.collection, recordId: ref.id, rootId: id, at: stamp });
      }
      // Cours : liens des devoirs restés tels que la suppression les a laissés
      if (this.collection === "courses" && traces.length > 0) {
        // Le cours tel qu'il est SUPPRIMÉ (état d'avant la restauration) : son updatedBy est
        // l'appareil qui l'a supprimé ; dans `after`, ce serait déjà l'appareil qui restaure
        const deletedCourse = findIn(before, { collection: "courses", id }) as unknown as Course;
        for (const homeworkId of planCourseRelinks(after, deletedCourse, traces).relink) {
          const ref: RecordRef = { collection: "homework", id: homeworkId };
          const next = validateRecord<SyncFields>("homework", revise(this.ctx, { ...findIn(after, ref), courseId: id } as SyncFields, stamp));
          after = withRecord(after, "homework", next as never);
          restored.push([ref, next]);
          await this.ctx.db.deletionLog.add({ id: newId(), batchId, kind: "restore", collection: "homework", recordId: homeworkId, rootId: id, field: "courseId", at: stamp });
        }
      }
      guardIntegrity(before, after);
      for (const [ref, record] of restored) await this.ctx.db.table(ref.collection).put(record);
      // La cible en premier, puis ce qui revient avec elle (devoirs reliés compris)
      return restored.map(([, record]) => record) as Array<CollectionTypes[K]>;
    });
  }
}

/** Dépôt d'une collection archivable (matières, enseignants) : archiver garde tout l'historique. */
export class ArchivableRepository<K extends "subjects" | "teachers"> extends SyncedRepository<K> {
  /** Archive : l'élément disparaît des choix, mais ses références restent valides. */
  archive(id: Id, options: WriteOptions = {}): Promise<CollectionTypes[K]> {
    return this.update(id, { archivedAt: this.ctx.now().toISOString() as Timestamp } as unknown as Patch<CollectionTypes[K]>, options);
  }

  unarchive(id: Id, options: WriteOptions = {}): Promise<CollectionTypes[K]> {
    return this.update(id, { archivedAt: undefined } as unknown as Patch<CollectionTypes[K]>, options);
  }

  /** Éléments actifs et non archivés (ceux qu'on propose dans les formulaires). */
  async listUnarchived(): Promise<Array<CollectionTypes[K]>> {
    return (await this.list()).filter((r) => (r as { archivedAt?: string }).archivedAt === undefined);
  }
}
