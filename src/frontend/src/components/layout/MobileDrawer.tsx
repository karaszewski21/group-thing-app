import {
  DrawerBackdrop,
  DrawerBody,
  DrawerCloseTrigger,
  DrawerContent,
  DrawerHeader,
  DrawerPositioner,
  DrawerRoot,
  Flex,
} from "@chakra-ui/react";
import { AdminBrand } from "./AdminBrand";
import { Link, useAppPathname } from "../../routing/navigation";
import { ClipboardList as PlansIcon, Coins as PointsIcon, Drama as UserScenesIcon, Settings as SettingsIcon, type LucideIcon } from "lucide-react";
import { ProductsIcon, PluginsIcon, KragIcon, CategoriesIcon, GroupsIcon, TermsIcon, PhotosIcon } from "../shared/Icons";
import { useAuth } from "../../auth/AuthContext";
import { PluginMenuItems } from "./PluginMenuItems";

interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface MobileNavItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
}

function MobileNavItem({ to, label, icon: Icon, onClick }: MobileNavItemProps) {
  const pathname = useAppPathname();
  const isActive = pathname.startsWith(to);

  return (
    <Flex asChild>
      <Link
        to={to}
        onClick={onClick}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "10px 16px",
          margin: "0 12px",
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
      </Link>
    </Flex>
  );
}

export function MobileDrawer({ open, onClose }: MobileDrawerProps) {
  const { permissions } = useAuth();
  const hasPluginManagement = permissions.includes("PLUGIN_MANAGEMENT");
  const isAdmin = permissions.includes("ADMIN");

  return (
    <DrawerRoot
      open={open}
      onOpenChange={(details) => {
        if (!details.open) onClose();
      }}
      placement="start"
    >
      <DrawerBackdrop />
      <DrawerPositioner>
        <DrawerContent bg="brand.900" color="white" maxW="220px">
          <DrawerHeader borderBottom="none" px="24px" pt="24px" pb="0">
            <AdminBrand onClick={onClose} />
          </DrawerHeader>
          <DrawerBody px="0" pt="16px">
            <Flex as="nav" direction="column" gap="2px" role="navigation" aria-label="Mobile navigation">
              <MobileNavItem to="/admin/products" label="Products" icon={ProductsIcon} onClick={onClose} />
              <MobileNavItem to="/" label="Krąg grupy" icon={KragIcon} onClick={onClose} />
              {isAdmin && (
                <MobileNavItem to="/admin/categories" label="Categories" icon={CategoriesIcon} onClick={onClose} />
              )}
              {(hasPluginManagement || isAdmin) && (
                <MobileNavItem to="/admin/plugins" label="Plugins" icon={PluginsIcon} onClick={onClose} />
              )}
              {isAdmin && (
                <MobileNavItem to="/admin/groups" label="Groups" icon={GroupsIcon} onClick={onClose} />
              )}
              {isAdmin && (
                <MobileNavItem to="/admin/terms" label="Terms" icon={TermsIcon} onClick={onClose} />
              )}
              {isAdmin && (
                <MobileNavItem to="/admin/photos" label="Photos" icon={PhotosIcon} onClick={onClose} />
              )}
              {isAdmin && (
                <MobileNavItem to="/admin/points" label="Points" icon={PointsIcon} onClick={onClose} />
              )}
              {isAdmin && (
                <MobileNavItem to="/admin/plans" label="Plans" icon={PlansIcon} onClick={onClose} />
              )}
              {isAdmin && (
                <MobileNavItem to="/admin/settings" label="Settings" icon={SettingsIcon} onClick={onClose} />
              )}
              {isAdmin && (
                <MobileNavItem to="/admin/user-scenes" label="User scenes" icon={UserScenesIcon} onClick={onClose} />
              )}
              {(hasPluginManagement || isAdmin) && (
                <PluginMenuItems heading="Pluginy" renderItem={(link) => <MobileNavItem {...link} onClick={onClose} />} />
              )}
            </Flex>
          </DrawerBody>
          <DrawerCloseTrigger />
        </DrawerContent>
      </DrawerPositioner>
    </DrawerRoot>
  );
}
