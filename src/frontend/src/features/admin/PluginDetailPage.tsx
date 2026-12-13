import {
  Box,
  Button,
  Flex,
  Text,
} from "@chakra-ui/react";
import { useCallback, useEffect, useState } from "react";
import { Link, useAppParams } from "../../routing/navigation";
import { getPlugin, setPluginEnabled } from "../../api/plugins";
import type { PluginResponse } from "../../api/plugins";
import { AdminBackLink } from "./AdminBackLink";
import { AdminPageHeader } from "./AdminPageHeader";

export function PluginDetailPage() {
  const { pluginId } = useAppParams<{ pluginId: string }>();
  const [plugin, setPlugin] = useState<PluginResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);

  const loadPlugin = useCallback(async () => {
    if (!pluginId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getPlugin(pluginId);
      setPlugin(data);
    } catch {
      setError("Nie udało się wczytać pluginu.");
    } finally {
      setLoading(false);
    }
  }, [pluginId]);

  useEffect(() => {
    void loadPlugin();
  }, [loadPlugin]);

  async function handleToggleEnabled() {
    if (!plugin || !pluginId) return;
    setToggling(true);
    try {
      const updated = await setPluginEnabled(pluginId, !plugin.enabled);
      setPlugin(updated);
    } catch {
      setError("Nie udało się zmienić stanu pluginu.");
    } finally {
      setToggling(false);
    }
  }

  if (loading) return <Text color="#5c7069">Ładowanie…</Text>;
  if (error) return <Text color="#b23b3b">{error}</Text>;
  if (!plugin) return <Text>Nie znaleziono pluginu.</Text>;

  return (
    <Box maxW="800px">
      <Box mb="24px">
        <AdminPageHeader
          before={<AdminBackLink to="/admin/plugins" label="Pluginy" />}
          title={plugin.name}
          action={
            <Button asChild variant="outline" size="sm">
              <Link to={`/admin/plugins/${plugin.id}/edit`}>Edytuj</Link>
            </Button>
          }
        />
      </Box>

      <Box bg="white" border="1px solid" borderColor="#ece5da" borderRadius="24px" p="32px">
        <Flex direction="column" gap="16px">
          <Box>
            <Text fontSize="12px" fontWeight="600" color="#5c7069" textTransform="uppercase">
              ID pluginu
            </Text>
            <Text fontFamily="monospace" color="#1e2e27">{plugin.id}</Text>
          </Box>
          <Box>
            <Text fontSize="12px" fontWeight="600" color="#5c7069" textTransform="uppercase">
              Wersja
            </Text>
            <Text color="#1e2e27">{plugin.version}</Text>
          </Box>
          <Box>
            <Text fontSize="12px" fontWeight="600" color="#5c7069" textTransform="uppercase">
              URL
            </Text>
            <Text color="#1e2e27">{plugin.url}</Text>
          </Box>
          {plugin.description && (
            <Box>
              <Text fontSize="12px" fontWeight="600" color="#5c7069" textTransform="uppercase">
                Opis
              </Text>
              <Text color="#1e2e27">{plugin.description}</Text>
            </Box>
          )}
          <Box>
            <Text fontSize="12px" fontWeight="600" color="#5c7069" textTransform="uppercase" mb="8px">
              Stan
            </Text>
            <Button
              size="sm"
              colorPalette={plugin.enabled ? "green" : "red"}
              variant="outline"
              onClick={handleToggleEnabled}
              loading={toggling}
            >
              {plugin.enabled ? "Włączony" : "Wyłączony"}
            </Button>
          </Box>
          <Box>
            <Text fontSize="12px" fontWeight="600" color="#5c7069" textTransform="uppercase" mb="8px">
              Punkty rozszerzeń
            </Text>
            {plugin.extensionPoints.length === 0 ? (
              <Text color="#8a9a92" fontSize="13px">Brak punktów rozszerzeń.</Text>
            ) : (
              <Box
                as="pre"
                p="16px"
                bg="#f6f1e8"
                borderRadius="12px"
                fontSize="13px"
                fontFamily="monospace"
                overflow="auto"
                border="1px solid"
                borderColor="#ece5da"
              >
                {JSON.stringify(plugin.extensionPoints, null, 2)}
              </Box>
            )}
          </Box>
        </Flex>
      </Box>
    </Box>
  );
}
