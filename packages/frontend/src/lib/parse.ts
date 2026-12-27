// What a solver can act on, checked before signing so a sentence no solver
// can carry out never reaches the chain.

import { getAddress, isAddress, parseEther } from "viem";

export type Parsed =
  | { ok: true; kind: "send"; amount: bigint; to: `0x${string}` }
  | { ok: false; reason: string };

const SEND = /^\s*(?:send|transfer)\s+(\d+(?:\.\d+)?|\.\d+)\s+pas\s+to\s+(0x[0-9a-z]*)\s*$/i;

export function parseIntent(text: string): Parsed {
  if (!text.trim()) return { ok: false, reason: "Write what should happen" };
  if (/^\s*bridge\b/i.test(text) || /\bfrom\s+\w+\s+to\s+\w+/i.test(text))
    return { ok: false, reason: "Bridging is not available yet. Send PAS on this network instead" };
  const m = text.match(SEND);
  if (!m) return { ok: false, reason: "Use the form: send 0.01 PAS to 0x…" };
  const digits = m[2].length - 2;
  if (digits !== 40) return { ok: false, reason: `That address has ${digits} characters after 0x. It needs 40` };
  if (!isAddress(m[2], { strict: false })) return { ok: false, reason: "That address has a character that is not 0-9 or a-f" };
  // A mixed-case address carries a checksum; a wrong one means a typo.
  const body = m[2].slice(2);
  const mixed = body !== body.toLowerCase() && body !== body.toUpperCase();
  if (mixed && !isAddress(m[2])) return { ok: false, reason: "That address fails its checksum. Check it for a typo" };
  if ((m[1].split(".")[1] ?? "").length > 18) return { ok: false, reason: "PAS has at most 18 decimals" };
  const amount = parseEther(m[1] as `${number}`);
  if (amount === 0n) return { ok: false, reason: "The amount must be above zero" };
  return { ok: true, kind: "send", amount, to: getAddress(m[2].toLowerCase()) };
}

export type Stage = "open" | "expired" | "working" | "done" | "failed" | "cancelled";

/** The contract keeps an unclaimed intent "Pending" after its deadline; nobody can claim it then. */
export function stageOf(status: number, deadline: number, now: number): Stage {
  if (status === 0) return now > deadline ? "expired" : "open";
  return (["open", "working", "done", "failed", "cancelled"] as const)[status];
}
