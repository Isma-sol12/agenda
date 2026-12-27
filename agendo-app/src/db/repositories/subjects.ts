/* Dépôt des matières (archivables). */
import type { Key } from "../../domain/schemas/common";
import type { Subject } from "../../domain/schemas/subject";
import type { DbContext } from "../context";
import { ArchivableRepository } from "./base";

export class SubjectsRepository extends ArchivableRepository<"subjects"> {
  constructor(ctx: DbContext) {
    super(ctx, "subjects");
  }

  /** Matières actives liées à une matière du catalogue (par exemple « maths »). */
  listByCatalogKey(catalogKey: Key): Promise<Subject[]> {
    return this.whereEquals("catalogKey", catalogKey);
  }
}
