/* =========================================================
   Abonnement aux changements de données (lot 3.0)

   Les écrans s'abonnent pour relire les données après chaque écriture
   validée : dans cet onglet (appel direct) et dans les autres onglets
   ouverts sur la même base (BroadcastChannel, s'il existe). Le message
   envoyé ne contient AUCUNE donnée : seulement « quelque chose a changé ».
   Un abonné défaillant n'empêche jamais les autres d'être prévenus.
   ========================================================= */

export interface ChangeHub {
  /** À appeler après une écriture validée. */
  notify(): void;
  /** Renvoie la fonction de désabonnement. */
  subscribe(listener: () => void): () => void;
  close(): void;
}

type ChannelConstructor = new (name: string) => BroadcastChannel;

export function createChangeHub(databaseName: string, Channel: ChannelConstructor | undefined = globalThis.BroadcastChannel): ChangeHub {
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // Un écran en erreur ne doit pas priver les autres de la mise à jour
      }
    }
  };
  let channel: BroadcastChannel | undefined;
  try {
    channel = Channel === undefined ? undefined : new Channel(`agendo-changes:${databaseName}`);
  } catch {
    channel = undefined; // canal refusé (contexte restreint) : seul cet onglet est prévenu
  }
  if (channel !== undefined) {
    channel.onmessage = emit;
    // Node (tests) : un canal ouvert ne doit pas empêcher le processus de se terminer
    (channel as { unref?: () => void }).unref?.();
  }
  return {
    notify() {
      emit();
      try {
        channel?.postMessage("changed");
      } catch {
        // Canal déjà fermé : les autres onglets se mettront à jour à leur prochaine lecture
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      listeners.clear();
      channel?.close();
    },
  };
}
