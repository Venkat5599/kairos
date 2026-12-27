import type { ReactNode } from "react";
import { ArrowLeft, FileCode2, ListChecks, PenLine, Users } from "lucide-react";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Mark } from "@/components/mark";
import { WalletButton } from "@/components/wallet";

const NAV = [
  { href: "#/", label: "Intents", icon: ListChecks, match: (p: string) => p === "/" || p.startsWith("/intent/") },
  { href: "#/new", label: "New intent", icon: PenLine, match: (p: string) => p === "/new" },
  { href: "#/solvers", label: "Solvers", icon: Users, match: (p: string) => p === "/solvers" },
  { href: "#/contracts", label: "Contracts", icon: FileCode2, match: (p: string) => p === "/contracts" },
];

export function Shell({ path, title, children }: { path: string; title: string; children: ReactNode }) {
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" render={<a href="/" aria-label="Kairos home page" />}>
                <Mark />
                <span className="text-lg font-medium group-data-[collapsible=icon]:hidden">Kairos</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu className="gap-1">
              {NAV.map((n) => (
                <SidebarMenuItem key={n.href}>
                  <SidebarMenuButton isActive={n.match(path)} tooltip={n.label} render={<a href={n.href} />}><n.icon className="size-4" /><span>{n.label}</span></SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton render={<a href="/" />} tooltip="Back to site"><ArrowLeft className="size-4" /><span>Back to site</span></SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <p className="px-2 pb-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">Polkadot Hub TestNet</p>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0 bg-background">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background px-4 md:px-6">
          <SidebarTrigger className="-ml-1 size-10 md:size-8" aria-label="Toggle navigation" />
          <h1 className="min-w-0 truncate text-base font-medium">{title}</h1>
          <div className="ml-auto shrink-0"><WalletButton /></div>
        </header>
        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
