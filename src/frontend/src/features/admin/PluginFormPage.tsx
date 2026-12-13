import {
  Box,
  Button,
  Flex,
  Input,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { useCallback, useEffect, useState } from "react";
import { Link, useAppNavigate, useAppParams } from "../../routing/navigation";
import { getPlugin, uploadManifest } from "../../api/plugins";
import type { ManifestPayload } from "../../api/plugins";
import { PrimaryButton } from "../../components/shared/PrimaryButton";
import { AdminBackLink } from "./AdminBackLink";
import { AdminPageHeader } from "./AdminPageHeader";

const labelStyle: React.CSSProperties = {
  fontSize: "14px",
  fontWeight: 600,
  color: "#1e2e27",
  display: "block",
  marginBottom: "6px",
};

const DEFAULT_MANIFEST: ManifestPayload = {
  name: "",
  version: "1.0.0",
  url: "",
  description: "",
  extensionPoints: [],
};

export function PluginFormPage() {
  const { pluginId } = useAppParams<{ pluginId: string }>();
  const navigate = useAppNavigate();
  const isEdit = Boolean(pluginId);

  const [id, setId] = useState(pluginId ?? "");
  const [manifestJson, setManifestJson] = useState(JSON.stringify(DEFAULT_MANIFEST, null, 2));
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(isEdit);
  const [error, setError] = useState<string | null>(null);

  const loadPlugin = useCallback(async () => {
    if (!pluginId) return;
    setLoadingData(true);
    try {
      const plugin = await getPlugin(pluginId);
      setId(plugin.id);
      const manifest: ManifestPayload = {
        name: plugin.name,
        version: plugin.version,
        url: plugin.url,
        description: plugin.description ?? undefined,
        extensionPoints: plugin.extensionPoints,
      };
      setManifestJson(JSON.stringify(manifest, null, 2));
    } catch {
      setError("Nie udało się wczytać pluginu.");
    } finally {
      setLoadingData(false);
    }
  }, [pluginId]);

  useEffect(() => {
    void loadPlugin();
  }, [loadPlugin]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!id.trim()) {
      setError("Podaj ID pluginu.");
      return;
    }

    let manifest: ManifestPayload;
    try {
      manifest = JSON.parse(manifestJson);
    } catch {
      setError("Manifest nie jest poprawnym JSON-em.");
      return;
    }

    setLoading(true);
    try {
      await uploadManifest(id.trim(), manifest);
      navigate(`/admin/plugins/${id.trim()}/detail`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać pluginu.");
    } finally {
      setLoading(false);
    }
  }

  if (loadingData) return <Text color="#5c7069">Ładowanie…</Text>;

  return (
    <Box maxW="700px">
      <Box mb="24px">
        <AdminPageHeader
          before={<AdminBackLink to="/admin/plugins" label="Pluginy" />}
          title={isEdit ? "Edytuj plugin" : "Nowy plugin"}
        />
      </Box>

      <Box as="form" onSubmit={handleSubmit} bg="white" border="1px solid" borderColor="#ece5da" borderRadius="24px" p="32px">
        <Flex direction="column" gap="20px">
          <Box>
            <label htmlFor="plugin-id" style={labelStyle}>
              ID pluginu <Text as="span" color="#b23b3b">*</Text>
            </label>
            <Input
              id="plugin-id"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="np. warehouse"
              required
              disabled={isEdit}
            />
            <Text fontSize="12px" color="#8a9a92" mt="6px">
              Unikalny identyfikator pluginu. Po utworzeniu nie da się go zmienić.
            </Text>
          </Box>

          <Box>
            <label htmlFor="plugin-manifest" style={labelStyle}>
              Manifest (JSON) <Text as="span" color="#b23b3b">*</Text>
            </label>
            <Textarea
              id="plugin-manifest"
              value={manifestJson}
              onChange={(e) => setManifestJson(e.target.value)}
              fontFamily="monospace"
              fontSize="13px"
              rows={16}
              placeholder='{"name": "...", "version": "1.0.0", "url": "..."}'
            />
            <Text fontSize="12px" color="#8a9a92" mt="6px">
              Manifest JSON z polami name, version, url, description i extensionPoints
            </Text>
          </Box>
        </Flex>

        {error && (
          <Box mt="16px" p="12px" bg="#f6e4e2" borderRadius="12px" fontSize="13px" color="#b23b3b">
            {error}
          </Box>
        )}

        <Flex justify="flex-end" gap="12px" mt="28px" pt="20px" borderTop="1px solid" borderColor="#f6f1e8">
          <Button asChild variant="outline">
            <Link to="/admin/plugins">Anuluj</Link>
          </Button>
          <PrimaryButton type="submit" loading={loading}>
            Zapisz plugin
          </PrimaryButton>
        </Flex>
      </Box>
    </Box>
  );
}
