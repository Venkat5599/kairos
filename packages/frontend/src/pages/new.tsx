import { useState } from "react";
import { formatEther, parseEther, zeroAddress } from "viem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { NONE, Panel, Reading, Rows, reportError, reportTx } from "@/components/bits";
import { encodePayment, send } from "@/lib/chain";
import { pas, short } from "@/lib/format";
import { parseIntent } from "@/lib/parse";
import { go } from "@/lib/router";
import { useStore } from "@/lib/store";
import { useWallet } from "@/lib/wallet";

const HOURS = [["1", "1 hour"], ["24", "1 day"], ["168", "1 week"]] as const;
const TIP = parseEther("0.1"); // a solver spends about 0.04 PAS on gas per intent

export function NewPage() {
  const { registry, solvers, refresh } = useStore();
  const { signer, balance, readBalance } = useWallet();
  const [text, setText] = useState("");
  const [custom, setCustom] = useState<string | null>(null); // null: follow the amount
  const [hours, setHours] = useState("24");
  const [busy, setBusy] = useState(false);
  if (!registry) return <Reading />;

  const p = parseIntent(text);
  const rewardText = custom ?? (p.ok ? formatEther(p.amount + TIP) : "");
  const reward = /^(\d+(\.\d{1,18})?|\.\d{1,18})$/.test(rewardText) ? parseEther(rewardText) : 0n;
  const margin = p.ok ? reward - p.amount : 0n;
  const active = solvers?.filter((s) => s.active).length;

  const problem = !p.ok ? p.reason
    : reward === 0n ? "Enter a reward"
    : margin <= 0n ? `Offer more than ${pas(p.amount)} PAS: the solver pays the transfer itself`
    : registry.paused ? "The registry is paused"
    : !signer ? "Connect a wallet to create it"
    : balance != null && balance <= reward ? "The wallet does not hold enough PAS"
    : null;

  async function create() {
    if (!signer || problem || !p.ok) return;
    setBusy(true);
    try {
      const tx = await send(signer, { fn: "createIntent", args: [{ description: text.trim(), data: encodePayment(p), reward, deadline: BigInt(Math.floor(Date.now() / 1000) + Number(hours) * 3600), rewardToken: zeroAddress }], value: reward });
      reportTx("Intent created", tx);
      await Promise.all([refresh(), readBalance()]);
      go("/");
    } catch (e) { reportError("Intent not created", e); } finally { setBusy(false); }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title="What should happen?">
        <form className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <label className="flex flex-col gap-2">
            <span className="sr-only">Intent</span>
            <Input id="intent" autoComplete="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder="send 0.01 PAS to 0x…" className="h-12 text-base" aria-describedby="read" aria-invalid={!!text && !p.ok} />
            <span id="read" className={`text-sm ${text && !p.ok ? "text-loss" : "text-muted-foreground"}`}>
              {p.ok ? `Reads as: send ${formatEther(p.amount)} PAS to ${short(p.to, 6)}` : text ? p.reason : "Plain words, one payment per intent"}
            </span>
          </label>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className="text-sm">Reward in PAS</span>
              <Input id="reward" inputMode="decimal" value={rewardText} onChange={(e) => setCustom(e.target.value.replace(/[^0-9.]/g, ""))} className="num h-10" />
            </label>
            <div className="flex flex-col gap-2">
              <span className="text-sm" id="dl">Open for</span>
              <ToggleGroup value={[hours]} onValueChange={(v: string[]) => v[0] && setHours(v[0])} variant="outline" className="grid w-full grid-cols-3" aria-labelledby="dl">
                {HOURS.map(([v, l]) => <ToggleGroupItem key={v} value={v} className="h-10">{l}</ToggleGroupItem>)}
              </ToggleGroup>
            </div>
          </div>
          <Button id="create" type="submit" size="lg" disabled={!!problem || busy} className="h-11 whitespace-normal">{busy ? "Waiting for the wallet" : text ? problem ?? "Create intent" : "Create intent"}</Button>
        </form>
      </Panel>
      <Panel title="What it costs" className="lg:self-start">
        <Rows rows={[
          ["You lock", reward ? `${formatEther(reward)} PAS` : NONE],
          ["Solver sends", p.ok ? `${formatEther(p.amount)} PAS` : NONE],
          ["Solver keeps", p.ok && margin > 0n ? `${formatEther(margin)} PAS` : NONE],
          ["Active solvers", active ?? NONE],
        ]} />
        <p className="mt-4 text-sm text-muted-foreground">You can cancel for a full refund until a solver claims it. If the solver gives up or runs out of time, you get the reward back plus {pas(registry.slash)} PAS from its stake.</p>
      </Panel>
    </div>
  );
}
