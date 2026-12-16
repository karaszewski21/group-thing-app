import { Box, Table, Text } from "@chakra-ui/react";
import { Link } from "../../routing/navigation";
import { useAuth } from "../../auth/AuthContext";
import { usePluginContext } from "../../plugins/host/PluginHost";
import { AdminTable } from "../../components/shared/AdminTable";
import { PrimaryButton } from "../../components/shared/PrimaryButton";
import { pluralPl } from "../../utils/plural";
import { AdminPageHeader } from "./AdminPageHeader";

export function PluginListPage() {
  const { permissions } = useAuth();
  const canManagePlugins = permissions.includes("PLUGIN_MANAGEMENT") || permissions.includes("ADMIN");
  const { plugins, loading, error } = usePluginContext();

  if (error) {
    return (
      <Box>
        <Text color="#b23b3b">Błąd: {error}</Text>
      </Box>
    );
  }

  return (
    <Box>
      <Box mb="24px">
        <AdminPageHeader
          title="Pluginy"
          subtitle="Zainstalowane pluginy"
          action={
            canManagePlugins && (
              <PrimaryButton asChild>
                <Link to="/admin/plugins/new">+ Dodaj plugin</Link>
              </PrimaryButton>
            )
          }
        />
      </Box>

      {loading ? (
        <Text color="#5c7069">Ładowanie…</Text>
      ) : plugins.length === 0 ? (
        <Box bg="white" border="1px solid" borderColor="#ece5da" borderRadius="24px" p="32px" textAlign="center">
          <Text color="#5c7069">Nie ma jeszcze żadnego pluginu.</Text>
        </Box>
      ) : (
        <AdminTable
          columns={["Nazwa", "ID pluginu", "Wersja", "URL", "Włączony"]}
          footer={`${plugins.length} ${pluralPl(plugins.length, "plugin", "pluginy", "pluginów")}`}
        >
          {plugins.map((plugin) => (
            <Table.Row key={plugin.id} _hover={{ bg: "#f6f1e8" }}>
              <Table.Cell fontWeight="700" color="#1e2e27">
                <Link to={`/admin/plugins/${plugin.id}/detail`} style={{ textDecoration: "none", color: "inherit" }}>
                  {plugin.name}
                </Link>
              </Table.Cell>
              <Table.Cell fontFamily="monospace" fontSize="13px" color="#5c7069">
                {plugin.id}
              </Table.Cell>
              <Table.Cell color="#1e2e27">{plugin.version}</Table.Cell>
              <Table.Cell fontSize="13px" color="#5c7069">
                {plugin.url}
              </Table.Cell>
              <Table.Cell>
                <Text
                  as="span"
                  px="10px"
                  py="4px"
                  borderRadius="full"
                  fontSize="12px"
                  fontWeight="800"
                  bg={plugin.enabled ? "#dcf5ec" : "#f6e4e2"}
                  color={plugin.enabled ? "#117b63" : "#b23b3b"}
                >
                  {plugin.enabled ? "Tak" : "Nie"}
                </Text>
              </Table.Cell>
            </Table.Row>
          ))}
        </AdminTable>
      )}
    </Box>
  );
}
