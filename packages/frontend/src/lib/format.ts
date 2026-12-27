import { formatEther } from "viem";
import { EXPLORER } from "./chain";

/** PAS with up to four decimals; a smaller non-zero amount says so. */
export function pas(wei: bigint): string {
  const n = Number(formatEther(wei));
  if (n > 0 && n < 0.0001) return "<0.0001";
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}
export const short = (a: string, n = 4) => `${a.slice(0, 2 + n)}…${a.slice(-n)}`;
export const day = (s: number) => new Date(s * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const when = (s: number) => `${day(s)}, ${new Date(s * 1000).toISOString().slice(11, 16)} UTC`;

export function left(deadline: number, now: number): string {
  const s = deadline - now;
  if (s <= 0) return "Passed";
  if (s < 3600) return `${Math.ceil(s / 60)} min left`;
  if (s < 172800) return `${Math.round(s / 3600)} h left`;
  return `${Math.round(s / 86400)} days left`;
}
export const txUrl = (h: string) => `${EXPLORER}/tx/${h}`;
export const addrUrl = (a: string) => `${EXPLORER}/account/${a}`;
