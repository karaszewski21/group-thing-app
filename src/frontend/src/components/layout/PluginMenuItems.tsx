import { Fragment, useId, type ReactNode } from "react";
import { Flex, Text } from "@chakra-ui/react";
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
  /** When given, the items are grouped under this visible heading. */
  heading?: string;
}

/** The `menu.main` plugin entries; nothing while loading or when there are none. */
export function PluginMenuItems({ renderItem, heading }: PluginMenuItemsProps) {
  const { getMenuItems, loading } = usePluginContext();
  const headingId = useId();

  if (loading) return null;

  const menuItems = getMenuItems();
  if (menuItems.length === 0) return null;

  const items = menuItems.map((item) => (
    <Fragment key={`${item.pluginId}-${item.path}`}>
      {renderItem({
        to: `/admin/plugins/${item.pluginId}${item.path}`,
        label: item.label ?? item.pluginName,
        icon: resolveIcon(item.icon),
      })}
    </Fragment>
  ));

  if (!heading) return <>{items}</>;

  return (
    <Flex direction="column" gap="2px" role="group" aria-labelledby={headingId}>
      <Text
        id={headingId}
        px="28px"
        pt="12px"
        pb="4px"
        fontSize="11px"
        fontWeight={700}
        textTransform="uppercase"
        color="rgba(255,255,255,0.6)"
      >
        {heading}
      </Text>
      {items}
    </Flex>
  );
}
