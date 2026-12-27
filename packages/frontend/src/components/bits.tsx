import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { addrUrl, short, txUrl } from "@/lib/format";
import type { Stage } from "@/lib/parse";
import { Refused } from "@/lib/chain";
import { toast } from "@/components/ui/toast";

export const NONE = "\u2014";

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="figure text-2xl leading-8">{value}</span>
      {sub != null && <span className="text-sm text-muted-foreground">{sub}</span>}
    </div>
  );
}
export function Stats({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-xl border bg-card p-5 sm:gap-x-6 xl:grid-cols-4">{children}</div>;
}
export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-card p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {title && <h2 className="text-base font-medium">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="num min-w-0 text-right break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Reading({ what = "Reading the chain" }: { what?: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{what}</p>;
}
function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="num inline-flex items-center gap-1 rounded-sm underline-offset-4 transition-colors hover:text-brand hover:underline">
      {children}
      <ExternalLink className="size-3" />
    </a>
  );
}
export const TxLink = ({ hash }: { hash: string }) => <Out href={txUrl(hash)}>{short(hash)}</Out>;
export const Addr = ({ a, full }: { a: string; full?: boolean }) => <Out href={addrUrl(a)}>{full ? <span className="break-all">{a}</span> : short(a)}</Out>;

const STAGE: Record<Stage, [string, string]> = {
  open: ["Open", "bg-brand"],
  expired: ["Expired", "bg-muted-foreground"],
  working: ["Being solved", "bg-foreground"],
  done: ["Completed", "bg-good"],
  failed: ["Failed", "bg-loss"],
  cancelled: ["Cancelled", "bg-muted-foreground"],
};
export function StageTag({ stage }: { stage: Stage }) {
  const [label, dot] = STAGE[stage];
  return <span className="inline-flex items-center gap-2 text-sm whitespace-nowrap"><span aria-hidden="true" className={cn("size-1.5 rounded-full", dot)} />{label}</span>;
}

export function reportTx(title: string, hash: string) {
  toast.add({ title, type: "success", actionProps: { children: "View", onClick: () => window.open(txUrl(hash), "_blank") } });
}
export function reportError(title: string, e: unknown) {
  const msg = (e as Error)?.message ?? String(e);
  const no = /user rejected|user denied|rejected the request/i.test(msg);
  toast.add({ title: no ? "Cancelled in the wallet" : title, description: no ? undefined : e instanceof Refused ? `The contract refused: ${msg}` : msg, type: no ? undefined : "error" });
}
