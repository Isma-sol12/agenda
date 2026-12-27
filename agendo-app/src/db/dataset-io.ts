/* =========================================================
   Lecture validée de la base, et garde d'intégrité des écritures

   - Chaque enregistrement lu est revalidé par son schéma Zod. Un
     enregistrement invalide n'est jamais transmis à l'interface : il
     est ignoré ici, et mis en quarantaine au démarrage (quarantine.ts).
   - guardIntegrity : une écriture est refusée si elle CRÉE une nouvelle
     incohérence (référence cassée, doublon, chevauchement…). Des
     incohérences déjà présentes (anciennes données) ne bloquent pas les
     modifications sans rapport : on ne peut pas aggraver, seulement réparer.
   ========================================================= */
import { COLLECTION_NAMES, emptyDataset, type CollectionName, type CollectionTypes, type Dataset } from "../domain/dataset";
import { checkIntegrity, type IntegrityIssue } from "../domain/relations";
import { SettingsSchema, type Settings } from "../domain/schemas/settings";
import type { StudentProfile } from "../domain/schemas/student";
import { isLive } from "../domain/schemas/sync";
import type { AgendoDatabase } from "./database";
import { RepositoryError } from "./errors";
import { TABLE_SCHEMAS, type SyncedTableName } from "./schema";

/** Valide une valeur lue ; undefined si elle est invalide. */
export function parseStored<T>(table: SyncedTableName, value: unknown): T | undefined {
  const parsed = TABLE_SCHEMAS[table].safeParse(value);
  return parsed.success ? (parsed.data as T) : undefined;
}

/** Tous les enregistrements valides d'une table (supprimés compris). */
export async function readValid<K extends SyncedTableName>(
  db: AgendoDatabase,
  table: K,
): Promise<Array<K extends CollectionName ? CollectionTypes[K] : StudentProfile>> {
  const rows = await db.table(table).toArray();
  return rows.map((row) => parseStored(table, row)).filter((r) => r !== undefined) as never;
}

/** Réglages validés, ou undefined (absents ou invalides). */
export async function readSettings(db: AgendoDatabase): Promise<Settings | undefined> {
  const row = await db.settings.get("current");
  const parsed = SettingsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : undefined;
}

/** Jeu de données complet et validé (à appeler dans une transaction). */
export async function loadDataset(db: AgendoDatabase): Promise<Dataset> {
  const data = emptyDataset();
  for (const name of COLLECTION_NAMES) {
    (data[name] as unknown[]) = await readValid(db, name);
  }
  const profile = (await readValid(db, "profile")).find(isLive);
  const settings = await readSettings(db);
  return { ...data, ...(profile === undefined ? {} : { profile }), ...(settings === undefined ? {} : { settings }) };
}

const issueKey = (i: IntegrityIssue) => JSON.stringify([i.code, i.collection, i.id, i.field ?? "", i.relatedId ?? ""]);

/** Problèmes présents après la modification et absents avant. */
export function newIssues(before: Dataset, after: Dataset): IntegrityIssue[] {
  const existing = new Set(checkIntegrity(before).map(issueKey));
  return checkIntegrity(after).filter((i) => !existing.has(issueKey(i)));
}

/** Refuse l'écriture si elle crée une incohérence. */
export function guardIntegrity(before: Dataset, after: Dataset): void {
  const issues = newIssues(before, after);
  if (issues.length > 0) {
    throw new RepositoryError("integrity", `Écriture refusée : ${issues.map((i) => i.code).join(", ")}`, issues);
  }
}

/** Copie du jeu de données où un enregistrement est remplacé (ou ajouté). */
export function withRecord<K extends CollectionName>(data: Dataset, name: K, record: CollectionTypes[K]): Dataset {
  const list = data[name] as Array<CollectionTypes[K]>;
  const id = (record as { id: string }).id;
  const others = list.filter((r) => (r as { id: string }).id !== id);
  return { ...data, [name]: [...others, record] };
}
