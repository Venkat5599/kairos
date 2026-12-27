import { Addr, Panel, Reading, Rows, Stat, Stats } from "@/components/bits";
import { REGISTRY } from "@/lib/chain";
import { pas } from "@/lib/format";
import { useStore } from "@/lib/store";

export function ContractsPage() {
  const { registry, intents } = useStore();
  if (!registry || !intents) return <Reading />;
  return (
    <div className="flex flex-col gap-6">
      <Stats>
        <Stat label="Registry" value={registry.paused ? "Paused" : "Running"} sub="Polkadot Hub TestNet" />
        <Stat label="Held by the registry" value={`${pas(registry.held)}`} sub="PAS, rewards plus stakes" />
        <Stat label="Smallest stake" value={pas(registry.minStake)} sub="PAS to become a solver" />
        <Stat label="Cost of a failure" value={pas(registry.slash)} sub="PAS off the solver's stake" />
      </Stats>
      <Panel title="Addresses">
        <Rows rows={[
          ["Intent registry", <Addr key="r" a={REGISTRY} full />],
          ["Owner", <Addr key="o" a={registry.owner} full />],
        ]} />
      </Panel>
      <Panel title="Know before you use it">
        <ul className="flex max-w-prose list-disc flex-col gap-2 pl-5 text-sm">
          <li>It only handles PAS payments on this network. Bridging to other chains is not supported.</li>
          <li>The description is only text. What gets paid is the recipient and amount stored with the intent.</li>
          <li>The owner can pause new intents, new claims and new solvers. Claimed work can still finish, and refunds still work.</li>
        </ul>
      </Panel>
    </div>
  );
}
