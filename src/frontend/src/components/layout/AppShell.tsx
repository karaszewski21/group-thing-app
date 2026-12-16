import { useState } from "react";
import { Header } from "./Header";
import { MobileDrawer } from "./MobileDrawer";
import { Sidebar } from "./Sidebar";

interface AppShellProps {
  children: React.ReactNode;
}

/** The admin panel's frame: the side menu (a drawer behind ☰ on a phone) and
 * the page on the cream background, at most 1000 px wide. */
export function AppShell({ children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div data-admin-shell className="flex min-h-screen bg-[#fbf8f3] text-ink">
      <Sidebar />
      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenuOpen={() => setDrawerOpen(true)} />
        <main className="mx-auto w-full max-w-250 flex-1 px-3.5 pt-4 pb-8 md:px-10 md:pt-8">{children}</main>
      </div>
    </div>
  );
}
