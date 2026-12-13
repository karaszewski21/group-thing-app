import { Fragment, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { usePluginContext } from "../../plugins/host/PluginHost";
import { resolveIcon } from "../shared/Icons";

export interface PluginMenuLink {
  to: string;
  label: string;
  icon: LucideIcon;
}

interface PluginMenuItemsProps {
  /** Renders one link in the host navigation's own item style. */
  renderItem: (link: PluginMenuLink) => ReactNode;
}

/** The `menu.main` plugin entries; nothing while loading or when there are none. */
export function PluginMenuItems({ renderItem }: PluginMenuItemsProps) {
  const { getMenuItems, loading } = usePluginContext();
  if (loading) return null;
  return (
    <>
      {getMenuItems().map((item) => (
        <Fragment key={`${item.pluginId}-${item.path}`}>
          {renderItem({
            to: `/admin/plugins/${item.pluginId}${item.path}`,
            label: item.label ?? item.pluginName,
            icon: resolveIcon(item.icon),
          })}
        </Fragment>
      ))}
    </>
  );
}
