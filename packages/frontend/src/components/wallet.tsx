import { useEffect } from "react";
import { ChevronDown, Copy, Droplet, ExternalLink, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { reportError } from "@/components/bits";
import { addrUrl, pas, short } from "@/lib/format";
import { findWallets, useWallet, type Found } from "@/lib/wallet";

const FAUCET = "https://faucet.polkadot.io/";

export function WalletButton() {
  const { found, signer, name, balance, connecting, connect, disconnect } = useWallet();
  useEffect(findWallets, []);
  const go = (w: Found) => connect(w).catch((e) => reportError("Wallet did not connect", e));

  if (!signer) {
    if (!found.length) return <Button size="sm" nativeButton={false} render={<a href="https://metamask.io/download/" target="_blank" rel="noreferrer" />}>Install a wallet</Button>;
    if (found.length === 1) return <Button size="sm" disabled={connecting} onClick={() => go(found[0])}>{connecting ? "Connecting" : "Connect wallet"}</Button>;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" disabled={connecting} />}>{connecting ? "Connecting" : "Connect wallet"}<ChevronDown className="size-4" /></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Wallets on this browser</DropdownMenuLabel>
            {found.map((w) => <DropdownMenuItem key={w.id} onClick={() => go(w)}>{w.icon && <img src={w.icon} alt="" className="size-4 rounded-sm" />}{w.name}</DropdownMenuItem>)}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" variant="outline" className="num" />}>
        {balance == null ? "Reading" : `${pas(balance)} PAS`}
        <span className="hidden text-muted-foreground sm:inline">{short(signer.address)}</span>
        <ChevronDown className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup><DropdownMenuLabel className="num">{short(signer.address, 6)}</DropdownMenuLabel></DropdownMenuGroup>
        <DropdownMenuItem onClick={() => window.open(FAUCET, "_blank")}><Droplet className="size-4" /> Get test PAS</DropdownMenuItem>
        <DropdownMenuItem closeOnClick={false} onClick={() => { void navigator.clipboard.writeText(signer.address); toast.add({ title: "Address copied" }); }}><Copy className="size-4" /> Copy address</DropdownMenuItem>
        <DropdownMenuItem onClick={() => window.open(addrUrl(signer.address), "_blank")}><ExternalLink className="size-4" /> View on explorer</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={disconnect}><LogOut className="size-4" /> Disconnect {name}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
