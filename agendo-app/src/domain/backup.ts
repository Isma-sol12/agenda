/* =========================================================
   Contenu d'une sauvegarde : contrôles et résumés (fonctions pures)

   - Doublons d'identifiant : TOUJOURS bloquants (deux enregistrements
     avec la même clé ne peuvent pas coexister : l'un serait perdu).
   - Autres incohérences (référence cassée, chevauchement…) : signalées.
     La base les tolère déjà à l'ouverture (signalées, jamais corrigées
     en silence) ; l'import les refuse par défaut, et ne les accepte que
     sur demande explicite, pour qu'une sauvegarde reste restaurable.
   ========================================================= */
import { COLLECTION_NAMES, type Dataset } from "./dataset";
import { checkIntegrity, type IntegrityIssue } from "./relations";
import { isLive, type SyncFields } from "./schemas/sync";
import { SYNCED_COLLECTIONS, type BackupContent } from "./schemas/backup";

export type SyncedCollection = (typeof SYNCED_COLLECTIONS)[number];

/** Problème qui empêche toujours d'écrire le contenu. */
export interface BlockingIssue {
  code: "duplicateId";
  table: SyncedCollection | "deletionLog";
  id: string;
}

export interface BackupCheck {
  blocking: BlockingIssue[];
  /** Incohérences entre données (hors doublons), comme celles signalées à l'ouverture. */
  integrityIssues: IntegrityIssue[];
}

/** Jeu de données correspondant (profil actif seulement, comme à la lecture de la base). */
export function contentToDataset(content: BackupContent): Dataset {
  const data = Object.fromEntries(COLLECTION_NAMES.map((name) => [name, content[name]])) as unknown as Dataset;
  const profile = content.profile.find(isLive);
  return { ...data, ...(profile === undefined ? {} : { profile }), ...(content.settings === undefined ? {} : { settings: content.settings }) };
}

function duplicates(table: BlockingIssue["table"], records: ReadonlyArray<{ id: string }>): BlockingIssue[] {
  const seen = new Set<string>();
  const issues: BlockingIssue[] = [];
  for (const { id } of records) {
    if (seen.has(id)) issues.push({ code: "duplicateId", table, id });
    seen.add(id);
  }
  return issues;
}

/** Contrôle un contenu déjà validé par son schéma. */
export function checkBackupContent(content: BackupContent): BackupCheck {
  const blocking = [...SYNCED_COLLECTIONS.map((name) => duplicates(name, content[name])).flat(), ...duplicates("deletionLog", content.deletionLog)];
  // Un même identifiant dans deux collections différentes ne gêne pas le stockage :
  // il reste signalé par checkIntegrity, comme à l'ouverture de la base.
  const integrityIssues = checkIntegrity(contentToDataset(content)).filter(
    (issue) => !(issue.code === "duplicateId" && blocking.some((b) => b.table === issue.collection && b.id === issue.id)),
  );
  return { blocking, integrityIssues };
}

/** Nombre d'éléments actifs et supprimés par table. */
export type ContentCounts = Record<SyncedCollection, { live: number; deleted: number }>;

export function countContent(content: Pick<BackupContent, SyncedCollection>): ContentCounts {
  const counts = {} as ContentCounts;
  for (const name of SYNCED_COLLECTIONS) {
    const records = content[name] as SyncFields[];
    const live = records.filter(isLive).length;
    counts[name] = { live, deleted: records.length - live };
  }
  return counts;
}

/** Horodatage le plus récent du contenu (undefined s'il est vide). */
export function latestStamp(content: BackupContent): string | undefined {
  let latest: string | undefined;
  const see = (stamp: string | undefined) => {
    if (stamp !== undefined && (latest === undefined || stamp > latest)) latest = stamp;
  };
  for (const name of SYNCED_COLLECTIONS) {
    for (const record of content[name] as SyncFields[]) {
      see(record.updatedAt);
      see(record.deletedAt);
    }
  }
  for (const entry of content.deletionLog) see(entry.at);
  see(content.settings?.updatedAt);
  return latest;
}
