import { Menu } from "lucide-react";
import { useAppPathname } from "../../routing/navigation";
import { adminSectionTitle } from "./adminSections";

interface HeaderProps {
  onMenuOpen: () => void;
}

/** The admin panel's top bar on a phone: ☰ opening the menu and the current
 * section's name. Wider screens have the side menu instead. */
export function Header({ onMenuOpen }: HeaderProps) {
  const title = adminSectionTitle(useAppPathname());
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-2 bg-[#0b3c31] px-2.5 text-white md:hidden">
      <button
        type="button"
        onClick={onMenuOpen}
        aria-label="Menu panelu"
        className="flex size-11 items-center justify-center rounded-xl hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
      >
        <Menu size={22} aria-hidden="true" />
      </button>
      <span className="font-serif text-[19px] font-extrabold">{title}</span>
    </header>
  );
}
