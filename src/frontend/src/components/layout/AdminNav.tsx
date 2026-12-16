import { useId, type ReactNode } from "react";
import {
  ArrowLeft,
  BarChart3 as AnalyticsIcon,
  Ban as ChatBansIcon,
  ClipboardList as PlansIcon,
  Coins as PointsIcon,
  Flag as ChatReportsIcon,
  Drama as UserScenesIcon,
  Settings as SettingsIcon,
  Users as AccountsIcon,
  type LucideIcon,
} from "lucide-react";
import { Link, useAppPathname } from "../../routing/navigation";
import { useAuth } from "../../auth/AuthContext";
import { useAdminChatReportCount } from "../../hooks/useAdminChatReports";
import { CategoriesIcon, GroupsIcon, PhotosIcon, PluginsIcon, ProductsIcon, TermsIcon } from "../shared/Icons";
import { AdminBrand } from "./AdminBrand";
import { isCurrentAdminPath } from "./adminSections";
import { NavCounter } from "./NavCounter";
import { PluginMenuItems } from "./PluginMenuItems";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

interface NavItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  /** A count after the label, hidden at 0. */
  count?: number;
  onNavigate?: () => void;
}

function NavItem({ to, label, icon: Icon, count = 0, onNavigate }: NavItemProps) {
  const active = isCurrentAdminPath(useAppPathname(), to);
  return (
    <Link
      to={to}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 text-[14.5px] no-underline ${FOCUS_RING} ${
        active ? "bg-primary-soft font-extrabold text-[#0b3c31]" : "font-bold text-[#d5eadf] hover:bg-white/10"
      }`}
    >
      <Icon size={18} aria-hidden="true" className="flex-none" />
      <span className="flex-1">{label}</span>
      <NavCounter count={count} />
    </Link>
  );
}

function NavSection({ heading, children }: { heading: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-0.5">
      <p id={id} className="mx-2.5 mt-3.5 mb-1 text-[11px] font-extrabold tracking-[0.08em] text-[#7fb59a] uppercase">
        {heading}
      </p>
      {children}
    </div>
  );
}

/** „Zgłoszenia” with the number of NEW chat reports; admins only, since the
 * count query is admin-only. */
function ChatReportsNavItem({ onNavigate }: { onNavigate?: () => void }) {
  const count = useAdminChatReportCount();
  return <NavItem to="/admin/chat-reports" label="Zgłoszenia" icon={ChatReportsIcon} count={count} onNavigate={onNavigate} />;
}

/** The admin panel's navigation, shared by the desktop `Sidebar` and the
 * phone `MobileDrawer`: the brand, the pages in five groups (Przegląd,
 * Katalog, Moderacja, Społeczność, Konfiguracja — plugin pages in the last one), then
 * „Wróć do aplikacji” and the signed-in admin with „Wyloguj”. `onNavigate`
 * runs on every link click, e.g. to close the drawer. */
export function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const { permissions, displayName, logout } = useAuth();
  const isAdmin = permissions.includes("ADMIN");
  const managesPlugins = isAdmin || permissions.includes("PLUGIN_MANAGEMENT");
  const item = (props: Omit<NavItemProps, "onNavigate">) => <NavItem {...props} onNavigate={onNavigate} />;
  const name = displayName ?? "Admin";

  return (
    <div className="flex min-h-full flex-col px-3 py-5">
      <div className="px-2 pb-3">
        <AdminBrand onClick={onNavigate} />
      </div>
      <nav aria-label="Panel admina" className="flex flex-col gap-0.5">
        {isAdmin && (
          <NavSection heading="Przegląd">
            {item({ to: "/admin/analytics", label: "Analityka", icon: AnalyticsIcon })}
          </NavSection>
        )}
        <NavSection heading="Katalog">
          {item({ to: "/admin/products", label: "Rzeczy", icon: ProductsIcon })}
          {isAdmin && item({ to: "/admin/categories", label: "Kategorie", icon: CategoriesIcon })}
        </NavSection>
        {isAdmin && (
          <NavSection heading="Moderacja">
            {item({ to: "/admin/photos", label: "Zdjęcia", icon: PhotosIcon })}
            <ChatReportsNavItem onNavigate={onNavigate} />
            {item({ to: "/admin/chat-bans", label: "Zablokowane konta", icon: ChatBansIcon })}
          </NavSection>
        )}
        {isAdmin && (
          <NavSection heading="Społeczność">
            {item({ to: "/admin/users", label: "Konta", icon: AccountsIcon })}
            {item({ to: "/admin/groups", label: "Grupy", icon: GroupsIcon })}
            {item({ to: "/admin/terms", label: "Terminy", icon: TermsIcon })}
            {item({ to: "/admin/user-scenes", label: "Sceny użytkowników", icon: UserScenesIcon })}
          </NavSection>
        )}
        {managesPlugins && (
          <NavSection heading="Konfiguracja">
            {isAdmin && item({ to: "/admin/points", label: "Punkty", icon: PointsIcon })}
            {isAdmin && item({ to: "/admin/plans", label: "Plany kont", icon: PlansIcon })}
            {isAdmin && item({ to: "/admin/settings", label: "Ustawienia", icon: SettingsIcon })}
            <PluginMenuItems renderItem={(link) => item(link)} />
            {item({ to: "/admin/plugins", label: "Pluginy", icon: PluginsIcon })}
          </NavSection>
        )}
      </nav>
      <div className="mt-auto flex flex-col gap-1.5 border-t border-white/10 pt-4">
        <Link
          to="/"
          onClick={onNavigate}
          className={`flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 text-[14.5px] font-bold text-[#d5eadf] no-underline hover:bg-white/10 ${FOCUS_RING}`}
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Wróć do aplikacji
        </Link>
        <div className="flex items-center gap-2.5 rounded-2xl bg-white/[0.07] px-2.5 py-2">
          <span aria-hidden="true" className="flex size-8 flex-none items-center justify-center rounded-full bg-orange text-[13px] font-extrabold text-ink">
            {name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13.5px] font-extrabold text-white">{name}</span>
          <button
            type="button"
            onClick={logout}
            className={`min-h-8 flex-none rounded-full border border-white/25 px-2.5 text-[12.5px] font-extrabold text-white hover:bg-white/10 ${FOCUS_RING}`}
          >
            Wyloguj
          </button>
        </div>
      </div>
    </div>
  );
}
