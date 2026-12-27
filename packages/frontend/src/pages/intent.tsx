import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Addr, Panel, Reading, Rows, StageTag, TxLink, reportError, reportTx } from "@/components/bits";
import { readSolver, send, type Intent, type Registry, type Solver } from "@/lib/chain";
import { pas, left, short, when } from "@/lib/format";
import { stageOf } from "@/lib/parse";
import { useNow, useStore } from "@/lib/store";
import { useWallet } from "@/lib/wallet";

const ZERO = /^0x0+$/;
const EVENT: Record<string, string> = { IntentCreated: "Created", IntentExecuting: "Claimed", IntentCompleted: "Completed", IntentFailed: "Failed", IntentCancelled: "Cancelled" };

function Actions({ i, registry }: { i: Intent; registry: Registry }) {
  const { signer, readBalance } = useWallet();
  const refresh = useStore((s) => s.refresh);
  const now = useNow();
  const [solver, setSolver] = useState<Solver | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const me = signer?.address;
  const p = i.payment;
  const stage = stageOf(i.status, i.deadline, now);
  const until = i.deadline + registry.grace;

  useEffect(() => { setSolver(null); if (me) readSolver(me).then(setSolver).catch(() => {}); }, [me, i.status]);

  async function run(label: string, title: string, f: () => Promise<`0x${string}`>) {
    setBusy(label);
    try { reportTx(title, await f()); await Promise.all([refresh(), readBalance()]); }
    catch (e) { reportError("That did not go through", e); } finally { setBusy(null); }
  }
  const words = (label: string, idle: string) => (busy === label ? "Waiting for the wallet" : idle);
  const note = (t: string) => <p className="text-sm text-muted-foreground">{t}</p>;

  if (stage === "done") return note("The recipient was paid. Nothing left to do.");
  if (stage === "failed") return note("The solver did not finish. The creator got the reward back, plus a penalty from the solver's stake.");
  if (stage === "cancelled") return note("The creator took the reward back.");
  if (!signer) return note("Connect a wallet to cancel or solve this intent.");

  if (stage === "working" && i.solver === me && p) return (
    <div className="flex flex-col gap-3">
      <Button id="complete" disabled={!!busy} onClick={() => run("complete", "Paid and completed", () => send(signer, { fn: "completeIntent", args: [i.id, "0x"], value: p.amount }))}>{words("complete", `Pay ${pas(p.amount)} PAS and complete`)}</Button>
      {note(`One transaction pays ${short(p.to)} and earns you ${pas(i.reward)} PAS. After ${when(until)} the creator can take the intent back.`)}
      <Button id="fail" variant="outline" disabled={!!busy} onClick={() => run("fail", "Marked as failed", () => send(signer, { fn: "failIntent", args: [i.id, "Solver gave up"] }))}>{words("fail", "Give up")}</Button>
      {note(`Giving up costs ${pas(registry.slash)} PAS of your stake.`)}
    </div>
  );
  if (stage === "working") return i.creator === me && now > until
    ? <Button id="reclaim" disabled={!!busy} onClick={() => run("reclaim", "Reward returned", () => send(signer, { fn: "reclaimIntent", args: [i.id] }))}>{words("reclaim", `Take back ${pas(i.reward)} PAS`)}</Button>
    : note(i.creator === me ? `A solver is on it. If it is not paid by ${when(until)}, you can take the reward back here.` : "A solver is on it.");

  return (
    <div className="flex flex-col gap-3">
      {i.creator === me && <Button id="cancel" variant={stage === "expired" ? "default" : "outline"} disabled={!!busy} onClick={() => run("cancel", `${pas(i.reward)} PAS refunded`, () => send(signer, { fn: "cancelIntent", args: [i.id] }))}>{words("cancel", `Cancel and take back ${pas(i.reward)} PAS`)}</Button>}
      {stage === "open" && p && (
        solver?.active ? <><Button id="claim" disabled={!!busy || registry.paused} onClick={() => run("claim", "Intent claimed", () => send(signer, { fn: "executeIntent", args: [i.id] }))}>{words("claim", "Claim this intent")}</Button>{note(`You will pay ${pas(p.amount)} PAS and earn ${pas(i.reward)} PAS.`)}</>
        : solver && <p className="text-sm text-muted-foreground">Want to solve it? <a href="#/solvers" className="text-foreground underline underline-offset-4">Register as a solver</a>.</p>
      )}
      {stage === "expired" && i.creator !== me && note("The deadline passed before anyone claimed it. Only the creator can act now, by taking the reward back.")}
    </div>
  );
}

export function IntentPage({ id }: { id: string }) {
  const { intents, traces, registry } = useStore();
  const now = useNow();
  if (!intents || !registry) return <Reading />;
  const i = intents.find((x) => x.id === id);
  if (!i) return <Reading what="No intent with that id on this registry" />;
  const p = i.payment;
  const stage = stageOf(i.status, i.deadline, now);
  const mine = (traces ?? []).filter((t) => t.intentId === i.id);
  return (
    <div className="flex flex-col gap-6">
      <a href="#/" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft className="size-4" /> Intents</a>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel>
            <div className="flex flex-col gap-5">
              <StageTag stage={stage} />
              <h2 className="text-xl font-medium break-words md:text-2xl">{i.description}</h2>
              <Rows rows={[
                ["Pays", p ? `${pas(p.amount)} PAS` : "Unreadable"],
                ...(p ? [["To", <Addr key="t" a={p.to} />] as [string, React.ReactNode]] : []),
                ["Reward", `${pas(i.reward)} PAS`],
                ["Creator", <Addr key="c" a={i.creator} />],
                ["Solver", ZERO.test(i.solver) ? "None yet" : <Addr key="s" a={i.solver} />],
                ["Created", when(i.createdAt)],
                ["Deadline", stage === "open" ? `${when(i.deadline)} (${left(i.deadline, now)})` : when(i.deadline)],
                ...(i.executedAt ? [["Completed", when(i.executedAt)] as [string, string]] : []),
              ]} />
            </div>
          </Panel>
          {mine.length > 0 && <Panel title="Transactions"><Rows rows={mine.map((t) => [EVENT[t.event] ?? t.event, <TxLink key={t.tx} hash={t.tx} />])} /></Panel>}
        </div>
        <Panel title="Actions" className="lg:self-start"><Actions i={i} registry={registry} /></Panel>
      </div>
    </div>
  );
}
