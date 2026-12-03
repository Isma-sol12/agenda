/* Dépôt des enseignants (archivables). */
import type { DbContext } from "../context";
import { ArchivableRepository } from "./base";

export class TeachersRepository extends ArchivableRepository<"teachers"> {
  constructor(ctx: DbContext) {
    super(ctx, "teachers");
  }
}
