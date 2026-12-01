import { useEffect } from "react";
import { Box, Text } from "@chakra-ui/react";
import { replaceAddress, useAppParams, useAppPathname, useNavigationGuard } from "../../routing/navigation";
import { usePluginContext } from "../../plugins/host/PluginHost";
import { MENU_MAIN } from "../../plugins/extensionPoints";
import { PluginFrame } from "../../plugins/slots/PluginFrame";
import { UnsavedChangesDialog } from "../editor/UnsavedChangesDialog";

export function PluginPageRoute() {
  const { pluginId = "" } = useAppParams<{ pluginId: string }>();
  const pathname = useAppPathname();
  const { plugins, loading, saveStateOf, resetSaveState, routeOf } = usePluginContext();
  const basePath = `/admin/plugins/${pluginId}`;

  // Leaving the document (`pathname: null`) is blocked too.
  const blocker = useNavigationGuard(
    (next) => saveStateOf(pluginId) !== "idle" && (next.pathname === null || !next.pathname.startsWith(basePath)),
  );

  useEffect(() => () => resetSaveState(pluginId), [pluginId, resetSaveState]);

  // The frame keeps its first src, so mirroring the plugin's route into the
  // address bar only makes a reload or a shared link reopen the same screen.
  const reportedRoute = routeOf(pluginId);
  useEffect(() => {
    if (reportedRoute === null) return;
    const target = reportedRoute === "/" ? basePath : basePath + reportedRoute;
    if (window.location.pathname !== target) replaceAddress(target);
  }, [basePath, reportedRoute]);

  if (loading) return <Text>Loading plugin...</Text>;

  const plugin = plugins.find((p) => p.id === pluginId);

  if (!plugin) {
    return (
      <Box p="32px">
        <Text color="red.500">Plugin not found: {pluginId}</Text>
      </Box>
    );
  }

  // Extract the path after /admin/plugins/:pluginId
  const pluginPath = pathname.slice(basePath.length) || "/";

  return (
    <Box h="100%" minH="calc(100vh - 120px)">
      <PluginFrame
        pluginId={plugin.id}
        pluginName={plugin.name}
        pluginUrl={plugin.url}
        contextType={MENU_MAIN}
        path={pluginPath}
      />
      {blocker.state === "blocked" && (
        <UnsavedChangesDialog
          body="Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Wyjście może je utracić."
          onDiscard={() => blocker.proceed()} onKeepEditing={() => blocker.reset()} />
      )}
    </Box>
  );
}
