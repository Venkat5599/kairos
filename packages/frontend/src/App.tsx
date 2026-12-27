import { useEffect } from "react";
import { Toaster } from "@/components/ui/toast";
import { Shell } from "@/components/shell";
import { IntentsPage } from "@/pages/intents";
import { IntentPage } from "@/pages/intent";
import { NewPage } from "@/pages/new";
import { SolversPage } from "@/pages/solvers";
import { ContractsPage } from "@/pages/contracts";
import { startPolling, useStore } from "@/lib/store";
import { match, useRoute, useScrollTop } from "@/lib/router";

export function App() {
  const path = useRoute();
  useScrollTop(path);
  useEffect(() => startPolling(), []);
  const error = useStore((s) => s.error);
  const m = match("/intent/:id", path);
  const [title, page] = m ? ["Intent", <IntentPage key={m.id} id={m.id} />]
    : path === "/new" ? ["New intent", <NewPage key="n" />]
    : path === "/solvers" ? ["Solvers", <SolversPage key="s" />]
    : path === "/contracts" ? ["Contracts", <ContractsPage key="c" />]
    : ["Intents", <IntentsPage key="i" />];
  return (
    <Toaster>
      <Shell path={path} title={title as string}>
        {error && <div role="alert" className="mb-4 rounded-lg border border-loss/30 bg-card px-4 py-3 text-sm text-loss">Could not read the chain: {error} Retrying shortly.</div>}
        {page}
      </Shell>
    </Toaster>
  );
}
