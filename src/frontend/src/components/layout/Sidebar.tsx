import { AdminNav } from "./AdminNav";

/** The admin panel's dark green side menu, from the `md` breakpoint up. */
export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-62 flex-none overflow-y-auto bg-[#0b3c31] [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin] md:block">
      <AdminNav />
    </aside>
  );
}
