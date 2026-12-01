import {
  Package,
  LayoutList,
  Leaf,
  Plug,
  CalendarDays,
  UsersRound,
  Tag,
  Users,
  Warehouse,
  Image as ImageIcon,
  Images,
  ArrowLeftRight,
  Backpack,
  type LucideIcon,
} from "lucide-react";
import * as icons from "lucide-react";

export const ProductsIcon = Package;
export const PluginsIcon = Plug;
export const WarehouseIcon = Warehouse;
export const KragIcon = Users;
export const CategoriesIcon = Tag;
export const GroupsIcon = UsersRound;
export const TermsIcon = CalendarDays;
export const PhotosIcon = Images;
/** "Udostępnia" avatar-corner marker (Avatar's `showsSharesIcon`). */
export const SharesIcon = ArrowLeftRight;
/** "Przynosi" avatar-corner marker (Avatar's `showsBringsIcon`). */
export const BringsIcon = Backpack;

const ICON_MAP: Record<string, LucideIcon> = {
  package: Package,
  "layout-list": LayoutList,
  plug: Plug,
  warehouse: Warehouse,
  footprint: Leaf,
};

export function resolveIcon(name?: string): LucideIcon {
  if (!name) return Plug;

  if (ICON_MAP[name]) return ICON_MAP[name];

  // Convert kebab-case "arrow-right" to PascalCase "ArrowRight" for lucide lookup
  const pascalCase = name
    .split("-")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("");

  const icon = (icons as Record<string, unknown>)[pascalCase];
  // lucide-react icons are forwardRef objects, not plain functions.
  if (typeof icon === "function" || (typeof icon === "object" && icon !== null)) return icon as LucideIcon;

  return Plug;
}

export function PhotoPlaceholder({ size = 24 }: { size?: number }) {
  return <ImageIcon size={size} stroke="#94a3b8" strokeWidth={1.5} />;
}
