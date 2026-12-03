/* =========================================================
   État de la sauvegarde, lu en direct (étape 3.2)

   Données (pour le rappel), dernier export et copies de sécurité ;
   relus après chaque écriture (useLiveData) : après une restauration,
   l'écran montre aussitôt les nouvelles copies.
   ========================================================= */
import { useCallback } from "react";
import { useLiveData } from "../../app/live";
import type { SnapshotSummary } from "../../db/backup";
import type { ReadyDatabase } from "../../db/open";
import type { Dataset } from "../../domain/dataset";

export interface BackupStatus {
  data: Dataset;
  snapshots: SnapshotSummary[];
}

type StatusDb = Pick<ReadyDatabase, "readDataset" | "listSnapshots" | "subscribe">;

export async function loadBackupStatus(db: Pick<ReadyDatabase, "readDataset" | "listSnapshots">): Promise<BackupStatus> {
  const [data, snapshots] = await Promise.all([db.readDataset(), db.listSnapshots()]);
  return { data, snapshots };
}

export function useBackupStatus(db: StatusDb) {
  const load = useCallback(() => loadBackupStatus(db), [db]);
  return useLiveData(db, load);
}

/** Données seules (rappel d'export, affiché sur tous les onglets). */
export function useDataset(db: Pick<ReadyDatabase, "readDataset" | "subscribe">) {
  const load = useCallback(() => db.readDataset(), [db]);
  return useLiveData(db, load);
}
