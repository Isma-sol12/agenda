/* Données vivantes : relecture après écriture, ordre des lectures, erreurs, fermeture */
import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { useLiveData, type LiveState } from "./live";

function fakeDb() {
  const listeners = new Set<() => void>();
  return {
    subscribe: vi.fn((listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    emit: () => act(() => listeners.forEach((l) => l())),
    count: () => listeners.size,
  };
}

let last: { state: LiveState<string>; retry: () => void };
function Show({ db, load }: { db: ReturnType<typeof fakeDb>; load: () => Promise<string> }) {
  last = useLiveData(db, load);
  return <p data-testid="s">{last.state.status === "ready" ? last.state.data : last.state.status}</p>;
}
const shown = () => screen.getByTestId("s").textContent;

describe("useLiveData", () => {
  it("lecture, puis relecture à chaque changement ; les données restent affichées pendant la relecture", async () => {
    const db = fakeDb();
    let value = "a";
    const load = vi.fn(() => Promise.resolve(value));
    render(<Show db={db} load={load} />);
    expect(shown()).toBe("loading");
    await act(async () => undefined);
    expect(shown()).toBe("a");
    value = "b";
    db.emit();
    expect(shown()).toBe("a");
    await act(async () => undefined);
    expect(shown()).toBe("b");
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("une lecture ancienne plus lente ne remplace jamais une plus récente", async () => {
    const db = fakeDb();
    const pending: ((v: string) => void)[] = [];
    const load = () => new Promise<string>((r) => pending.push(r));
    render(<Show db={db} load={load} />);
    db.emit();
    await act(async () => pending[1]?.("récent"));
    expect(shown()).toBe("récent");
    await act(async () => pending[0]?.("ancien"));
    expect(shown()).toBe("récent");
  });
  it("erreur, puis « Réessayer » : chargement puis données ; une erreur ancienne est ignorée", async () => {
    const db = fakeDb();
    const load = vi.fn().mockRejectedValueOnce(new Error("panne")).mockResolvedValue("ok");
    render(<Show db={db} load={load} />);
    await act(async () => undefined);
    expect(last.state).toEqual({ status: "error", error: new Error("panne") });
    act(() => last.retry());
    expect(shown()).toBe("loading");
    await act(async () => undefined);
    expect(shown()).toBe("ok");

    let reject: (e: Error) => void = () => undefined;
    load.mockImplementationOnce(() => new Promise((_, r) => (reject = r)));
    db.emit();
    db.emit();
    await act(async () => undefined);
    await act(async () => reject(new Error("ancienne")));
    expect(shown()).toBe("ok");
  });
  it("fermeture de l'écran : désabonné, aucune mise à jour ensuite", async () => {
    const db = fakeDb();
    let resolve: (v: string) => void = () => undefined;
    const view = render(<Show db={db} load={() => new Promise((r) => (resolve = r))} />);
    expect(db.count()).toBe(1);
    view.unmount();
    expect(db.count()).toBe(0);
    await act(async () => resolve("trop tard"));
    expect(last.state.status).toBe("loading");

    let reject: (e: Error) => void = () => undefined;
    const second = render(<Show db={db} load={() => new Promise((_, r) => (reject = r))} />);
    second.unmount();
    await act(async () => reject(new Error("trop tard")));
    expect(last.state.status).toBe("loading");
  });
});
