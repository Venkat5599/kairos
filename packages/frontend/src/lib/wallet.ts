import { create } from "zustand";
import { getAddress, type EIP1193Provider } from "viem";
import { client, type Signer } from "./chain";

export interface Found { id: string; name: string; icon: string | null; provider: EIP1193Provider }
interface WalletStore {
  found: Found[];
  signer: Signer | null;
  name: string | null;
  balance: bigint | null;
  connecting: boolean;
  connect: (w: Found, silent?: boolean) => Promise<void>;
  disconnect: () => void;
  readBalance: () => Promise<void>;
}
const KEY = "kairos.wallet";
let unlisten = () => {};

export const useWallet = create<WalletStore>((set, get) => ({
  found: [], signer: null, name: null, balance: null, connecting: false,
  async connect(w, silent = false) {
    set({ connecting: !silent });
    try {
      const use = (accounts: readonly string[]) => {
        if (!accounts[0]) return get().disconnect();
        set({ signer: { address: getAddress(accounts[0]), provider: w.provider }, name: w.name, balance: null });
        void get().readBalance();
      };
      const accounts = await w.provider.request({ method: silent ? "eth_accounts" : "eth_requestAccounts" });
      if (!accounts[0]) return;
      unlisten();
      w.provider.on?.("accountsChanged", use);
      unlisten = () => w.provider.removeListener?.("accountsChanged", use);
      localStorage.setItem(KEY, w.id);
      use(accounts);
    } finally { set({ connecting: false }); }
  },
  disconnect() {
    unlisten(); unlisten = () => {};
    localStorage.removeItem(KEY);
    set({ signer: null, name: null, balance: null });
  },
  async readBalance() {
    const a = get().signer?.address;
    if (!a) return;
    try { const balance = await client.getBalance({ address: a }); if (get().signer?.address === a) set({ balance }); } catch { /* shown as not read */ }
  },
}));

function add(w: Found) {
  const { found, connect, signer } = useWallet.getState();
  if (found.some((f) => f.id === w.id || f.provider === w.provider)) return;
  useWallet.setState({ found: [...found, w] });
  if (!signer && localStorage.getItem(KEY) === w.id) void connect(w, true).catch(() => {});
}
export function findWallets() {
  window.addEventListener("eip6963:announceProvider", (e) => {
    const d = (e as CustomEvent<{ info: { rdns: string; name: string; icon: string }; provider: EIP1193Provider }>).detail;
    add({ id: d.info.rdns, name: d.info.name, icon: d.info.icon, provider: d.provider });
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  const legacy = (window as { ethereum?: EIP1193Provider }).ethereum;
  setTimeout(() => { if (legacy && !useWallet.getState().found.length) add({ id: "injected", name: "Browser wallet", icon: null, provider: legacy }); }, 300);
}
