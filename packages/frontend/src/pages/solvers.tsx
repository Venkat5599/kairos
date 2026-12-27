import { useEffect, useState } from "react";
import { getAddress, isAddress } from "viem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Addr, Panel, Reading, Rows, reportError, reportTx } from "@/components/bits";
import { readSolver, send, type Registry, type Solver } from "@/lib/chain";
import { day, pas } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useWallet } from "@/lib/wallet";

const ID0 = `0x${"0".repeat(64)}` as const; // claimReward ignores its argument

function Desk({ registry }: { registry: Registry }) {
  const { signer, readBalance } = useWallet();
  const loadTraces = useStore((s) => s.loadTraces);
  const [me, setMe] = useState<Solver | null>(null);
  const [busy, setBusy] = useState(false);
  const a = signer?.address;
  useEffect(() => { setMe(null); if (a) readSolver(a).then(setMe).catch(() => {}); }, [a]);
  if (!signer) return <p className="text-sm text-muted-foreground">Connect a wallet to register, or to collect what you have earned.</p>;
  if (!me) return <Reading what="Reading your record" />;
  async function run(title: string, f: () => Promise<string>) {
    setBusy(true);
    try { reportTx(title, await f()); setMe(await readSolver(a!)); await Promise.all([loadTraces(), readBalance()]); }
    catch (e) { reportError("That did not go through", e); } finally { setBusy(false); }
  }
  return (
    <div className="flex flex-col gap-4">
      {me.active ? <Rows rows={[["Stake", `${pas(me.stake)} PAS`], ["Completed", String(me.executed)], ["Failed", String(me.failed)], ["To collect", `${pas(me.owed)} PAS`]]} />
        : <p className="text-sm text-muted-foreground">Stake {pas(registry.minStake)} PAS to claim intents. You get it back when you leave, minus {pas(registry.slash)} PAS for each intent you fail.</p>}
      {me.owed > 0n && <Button disabled={busy} onClick={() => run("Rewards collected", () => send(signer, { fn: "claimReward", args: [ID0] }))}>Collect {pas(me.owed)} PAS</Button>}
      {me.active ? <Button variant="outline" disabled={busy} onClick={() => run("Stake returned", () => send(signer, { fn: "deregisterSolver", args: [] }))}>Leave and take back the stake</Button>
        : <Button id="register" disabled={busy || registry.paused} onClick={() => run("Registered as a solver", () => send(signer, { fn: "registerSolver", args: [], value: registry.minStake }))}>{busy ? "Waiting for the wallet" : `Stake ${pas(registry.minStake)} PAS and register`}</Button>}
    </div>
  );
}

export function SolversPage() {
  const { registry, solvers } = useStore();
  const [q, setQ] = useState("");
  const [hit, setHit] = useState<Solver | "none" | null>(null);
  if (!registry) return <Reading />;
  async function look() {
    if (!isAddress(q, { strict: false })) return;
    try { const s = await readSolver(getAddress(q.toLowerCase())); setHit(s.registeredAt ? s : "none"); } catch (e) { reportError("Could not read that address", e); }
  }
  const rows = hit && hit !== "none" ? [hit, ...(solvers ?? []).filter((s) => s.address !== hit.address)] : solvers;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Panel title="Solvers" className="lg:self-start" action={
        <form className="flex w-full gap-2 sm:w-auto" onSubmit={(e) => { e.preventDefault(); void look(); }}>
          <Input value={q} onChange={(e) => { setQ(e.target.value.trim()); setHit(null); }} placeholder="Look up an address" aria-label="Solver address" className="num h-8 sm:w-64" />
          <Button size="sm" variant="outline" type="submit" disabled={!isAddress(q, { strict: false })}>Look up</Button>
        </form>}>
        {hit === "none" && <p className="mb-3 text-sm text-loss">That address has never registered.</p>}
        {!rows ? <Reading what="Looking for solvers" /> : rows.length === 0 ? <Reading what="No solver found yet" /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Solver</TableHead><TableHead className="text-right">Stake</TableHead><TableHead className="text-right">Completed</TableHead><TableHead className="hidden text-right md:table-cell">Failed</TableHead><TableHead className="hidden md:table-cell">Since</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((s) => (
                <TableRow key={s.address}>
                  <TableCell><Addr a={s.address} /></TableCell>
                  <TableCell className="num text-right whitespace-nowrap">{pas(s.stake)} PAS</TableCell>
                  <TableCell className="num text-right">{String(s.executed)}</TableCell>
                  <TableCell className="num hidden text-right md:table-cell">{String(s.failed)}</TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{day(s.registeredAt)}</TableCell>
                  <TableCell className="hidden sm:table-cell">{s.active ? "Active" : "Left"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="mt-4 text-sm text-muted-foreground">The contract keeps no list of solvers. This one comes from the event logs the network still serves, so look up any address that is missing.</p>
      </Panel>
      <Panel title="Your solver desk" className="lg:self-start"><Desk registry={registry} /></Panel>
    </div>
  );
}
