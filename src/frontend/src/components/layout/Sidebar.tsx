import { Box, Flex } from "@chakra-ui/react";
import { AdminBrand } from "./AdminBrand";
import { NavCounter } from "./NavCounter";
import { Link, useAppPathname } from "../../routing/navigation";
import { Ban as ChatBansIcon, ClipboardList as PlansIcon, Coins as PointsIcon, Flag as ChatReportsIcon, Drama as UserScenesIcon, Settings as SettingsIcon, type LucideIcon } from "lucide-react";
import { ProductsIcon, PluginsIcon, KragIcon, CategoriesIcon, GroupsIcon, TermsIcon, PhotosIcon } from "../shared/Icons";
import { PluginMenuItems } from "./PluginMenuItems";
import { useAuth } from "../../auth/AuthContext";
import { useAdminChatReportCount } from "../../hooks/useAdminChatReports";

interface NavItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  /** A danger-tone count after the label, hidden at 0. */
  count?: number;
}

function NavItem({ to, label, icon: Icon, count = 0 }: NavItemProps) {
  const pathname = useAppPathname();
  const isActive = pathname.startsWith(to);

  return (
    <Flex asChild px="12px">
      <Link
        to={to}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "10px 16px",
          fontSize: "14px",
          fontWeight: 500,
          textDecoration: "none",
          color: isActive ? "white" : "rgba(255,255,255,0.7)",
          background: isActive ? "rgba(59,130,246,0.35)" : "transparent",
          borderRadius: "8px",
          transition: "all 0.15s",
        }}
      >
        <Icon size={18} />
        {label}
        <NavCounter count={count} />
      </Link>
    </Flex>
  );
}

/** „Zgłoszenia” with the number of NEW chat reports; rendered for admins only,
 * since the count query is admin-only. */
function ChatReportsNavItem() {
  const count = useAdminChatReportCount();
  return <NavItem to="/admin/chat-reports" label="Zgłoszenia" icon={ChatReportsIcon} count={count} />;
}

export function Sidebar() {
  const { permissions } = useAuth();
  const hasPluginManagement = permissions.includes("PLUGIN_MANAGEMENT");
  const isAdmin = permissions.includes("ADMIN");

  return (
    <Box
      as="aside"
      w="220px"
      bg="brand.900"
      color="white"
      py="24px"
      flexShrink={0}
      display={{ base: "none", md: "block" }}
    >
      <Box px="20px" pb="28px">
        <AdminBrand />
      </Box>
      <Flex as="nav" direction="column" gap="2px" role="navigation" aria-label="Main navigation">
        <NavItem to="/admin/products" label="Products" icon={ProductsIcon} />
        {isAdmin && <NavItem to="/admin/categories" label="Categories" icon={CategoriesIcon} />}
        {isAdmin && <NavItem to="/admin/groups" label="Groups" icon={GroupsIcon} />}
        {isAdmin && <NavItem to="/admin/terms" label="Terms" icon={TermsIcon} />}
        {isAdmin && <NavItem to="/admin/photos" label="Photos" icon={PhotosIcon} />}
        {isAdmin && <ChatReportsNavItem />}
        {isAdmin && <NavItem to="/admin/chat-bans" label="Zablokowane konta" icon={ChatBansIcon} />}
        {isAdmin && <NavItem to="/admin/points" label="Points" icon={PointsIcon} />}
        {isAdmin && <NavItem to="/admin/plans" label="Plans" icon={PlansIcon} />}
        {isAdmin && <NavItem to="/admin/settings" label="Settings" icon={SettingsIcon} />}
        {isAdmin && <NavItem to="/admin/user-scenes" label="User scenes" icon={UserScenesIcon} />}
        {(hasPluginManagement || isAdmin) && <PluginMenuItems renderItem={(link) => <NavItem {...link} />} />}
        {(hasPluginManagement || isAdmin) && (
          <NavItem to="/admin/plugins" label="Plugins" icon={PluginsIcon} />
        )}
        <NavItem to="/" label="Panel" icon={KragIcon} />
      </Flex>
    </Box>
  );
}
