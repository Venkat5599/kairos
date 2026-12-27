import { useEffect, useState } from "react";
import { create } from "zustand";
import { readIntents, readRegistry, readSolver, readTraces, type Intent, type Registry, type Solver, type Trace } from "./chain";

interface Store {
  registry: Registry | null;
  intents: Intent[] | null;
  solvers: Solver[] | null;
  traces: Trace[] | null;
  error: string | null;
  refresh: () => Promise<void>;
  loadTraces: () => Promise<void>;
  loadSolvers: () => Promise<void>;
}
const ZERO = "0x0000000000000000000000000000000000000000";

export const useStore = create<Store>((set, get) => ({
  registry: null, intents: null, solvers: null, traces: null, error: null,
  async refresh() {
    try {
      const [registry, intents] = await Promise.all([readRegistry(), readIntents()]);
      set({ registry, intents, error: null });
      if (get().traces) await get().loadSolvers();
    } catch (e) { set({ error: (e as Error & { shortMessage?: string }).shortMessage ?? (e as Error).message }); }
  },
  async loadTraces() {
    try { set({ traces: await readTraces() }); } catch { set({ traces: get().traces ?? [] }); } // links are extra; pages work without them
    await get().loadSolvers();
  },
  async loadSolvers() {
    const seen = new Set([...(get().traces ?? []).map((t) => t.solver), ...(get().intents ?? []).map((i) => i.solver)]);
    try {
      const rows = await Promise.all([...seen].filter((a) => a && a !== ZERO).map((a) => readSolver(a!)));
      set({ solvers: rows.sort((a, b) => Number(b.executed - a.executed)) });
    } catch (e) { set({ error: (e as Error).message }); }
  },
}));

export function startPolling(ms = 45_000) {
  const { refresh, loadTraces } = useStore.getState();
  void refresh().then(loadTraces);
  const t = setInterval(() => { if (!document.hidden) void refresh(); }, ms);
  return () => clearInterval(t);
}

/** Seconds, ticking: deadlines pass while a page is open. */
export function useNow(ms = 15_000) {
  const [now, set] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const t = setInterval(() => set(Math.floor(Date.now() / 1000)), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
