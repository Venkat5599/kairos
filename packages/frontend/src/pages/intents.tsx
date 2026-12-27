import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Addr, NONE, Panel, Reading, StageTag, Stat, Stats } from "@/components/bits";
import { pas, day, left } from "@/lib/format";
import { stageOf } from "@/lib/parse";
import { go } from "@/lib/router";
import { useNow, useStore } from "@/lib/store";
import { useWallet } from "@/lib/wallet";

type Filter = "all" | "open" | "mine";

export function IntentsPage() {
  const { intents, registry, solvers } = useStore();
  const me = useWallet((s) => s.signer?.address);
  const now = useNow();
  const [filter, setFilter] = useState<Filter>("all");
  if (!intents || !registry) return <Reading />;
  const rows = intents.map((i) => ({ ...i, stage: stageOf(i.status, i.deadline, now) }));
  const open = rows.filter((r) => r.stage === "open");
  const done = rows.filter((r) => r.stage === "done").length;
  const shown = filter === "open" ? open : filter === "mine" ? rows.filter((r) => r.creator === me || r.solver === me) : rows;

  return (
    <div className="flex flex-col gap-6">
      <Stats>
        <Stat label="Open now" value={open.length} sub={`${rows.length} created in total`} />
        <Stat label="Rewards on offer" value={pas(open.reduce((a, r) => a + r.reward, 0n))} sub="PAS, on open intents" />
        <Stat label="Completed" value={done} sub={done ? "Recipient paid on chain" : "None so far"} />
        <Stat label="Active solvers" value={solvers ? solvers.filter((s) => s.active).length : NONE} sub={`Joining takes a ${pas(registry.minStake)} PAS stake`} />
      </Stats>
      <Panel
        title="Intents"
        action={
          <ToggleGroup value={[filter]} onValueChange={(v: string[]) => v[0] && setFilter(v[0] as Filter)} variant="outline" size="sm" aria-label="Filter intents">
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="open">Open</ToggleGroupItem>
            <ToggleGroupItem value="mine">Mine</ToggleGroupItem>
          </ToggleGroup>
        }
      >
        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-10">
            <p className="text-sm text-muted-foreground">{filter === "mine" ? (me ? "This wallet has no intents yet" : "Connect a wallet to see your intents") : filter === "open" ? "Nothing is waiting for a solver" : "No intents yet"}</p>
            <Button nativeButton={false} render={<a href="#/new" />}>Write an intent</Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Intent</TableHead>
                <TableHead className="text-right">Reward</TableHead>
                <TableHead className="hidden lg:table-cell">Creator</TableHead>
                <TableHead className="hidden md:table-cell">Deadline</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) go(`/intent/${r.id}`); }}>
                  <TableCell className="max-w-0 w-full">
                    <a href={`#/intent/${r.id}`} className="block truncate font-medium">{r.description}</a>
                    <span className="text-sm text-muted-foreground">Created {day(r.createdAt)}</span>
                  </TableCell>
                  <TableCell className="num text-right whitespace-nowrap">{pas(r.reward)} PAS</TableCell>
                  <TableCell className="hidden lg:table-cell"><Addr a={r.creator} /></TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{r.stage === "open" ? left(r.deadline, now) : day(r.deadline)}</TableCell>
                  <TableCell><StageTag stage={r.stage} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
