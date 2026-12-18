import { Badge, Box, Button, Flex, Table, Text } from "@chakra-ui/react";
import { useState } from "react";
import { PAGE_SIZE } from "../../api/pagination";
import type { AdminUserSceneResponse, SceneUsage } from "../../api/scenes";
import { AdminTable } from "../../components/shared/AdminTable";
import { ConfirmDialog } from "../../components/shared/ConfirmDialog";
import { EmptyState } from "../../components/shared/EmptyState";
import { Pagination } from "../../components/shared/Pagination";
import { useAdminUserScenes } from "../../hooks/useAdminUserScenes";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { AdminFilterChips } from "./AdminFilterChips";
import { AdminPageHeader } from "./AdminPageHeader";
import { SceneAvatar } from "../scenes/SceneAvatar";
import { deleteConfirmBody } from "../scenes/sceneUsage";

type Filter = "all" | "active" | "blocked";

const FILTERS: { key: Filter; blocked: boolean | null; label: string }[] = [
  { key: "all", blocked: null, label: "Wszystkie" },
  { key: "active", blocked: false, label: "Aktywne" },
  { key: "blocked", blocked: true, label: "Zablokowane" },
];

/** „2 grupy” and „1 termin” parts, empty when the scene is not used anywhere. */
function usageParts(usage: SceneUsage): string[] {
  const parts: string[] = [];
  if (usage.groups > 0) parts.push(`${usage.groups} ${pluralPl(usage.groups, "grupa", "grupy", "grup")}`);
  if (usage.terms > 0) parts.push(`${usage.terms} ${pluralPl(usage.terms, "termin", "terminy", "terminów")}`);
  return parts;
}

function blockMessage(scene: AdminUserSceneResponse) {
  const parts = usageParts(scene.usage);
  const subject = `Scena „${scene.name}” (${scene.owner_name})`;
  const owner = "Właściciel zobaczy ją jako zablokowaną i nie przypisze jej ponownie.";
  return parts.length === 0
    ? `${subject} nie jest nigdzie używana. ${owner}`
    : `${subject} jest używana w: ${parts.join(" i ")}. Pokażą one zamiast niej scenę grupy albo domyślną. ${owner}`;
}

/** ADMIN-only: every user-created scene, newest first, filterable by status,
 * with Zablokuj (after a confirm naming the owner and usage), Odblokuj and
 * Usuń (after a confirm naming the usage). */
export function UserScenesPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const blocked = FILTERS.find((f) => f.key === filter)?.blocked ?? null;
  const { data, loading, error, setBlocked, remove } = useAdminUserScenes(blocked, page);
  const [toBlock, setToBlock] = useState<AdminUserSceneResponse | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<AdminUserSceneResponse | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function openBlock(scene: AdminUserSceneResponse) {
    setBlockError(null);
    setActionError(null);
    setToBlock(scene);
  }

  async function confirmBlock() {
    if (toBlock === null) return;
    setBlocking(true);
    setBlockError(null);
    try {
      await setBlocked(toBlock.id, true);
      setToBlock(null);
    } catch (err) {
      setBlockError(err instanceof Error ? err.message : String(err));
    } finally {
      setBlocking(false);
    }
  }

  function openDelete(scene: AdminUserSceneResponse) {
    setDeleteError(null);
    setActionError(null);
    setToDelete(scene);
  }

  async function confirmDelete() {
    if (toDelete === null) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await remove(toDelete.id);
      setToDelete(null);
      // The last scene of a later page is gone: that page no longer exists.
      if (data.items.length === 1 && page > 1) setPage(page - 1);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  }

  async function unblock(scene: AdminUserSceneResponse) {
    setUnblockingId(scene.id);
    setActionError(null);
    try {
      await setBlocked(scene.id, false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setUnblockingId(null);
    }
  }

  const scenes = data.items;

  return (
    <Box>
      <Box mb="24px">
        <AdminPageHeader
          title="Sceny użytkowników"
          subtitle="Sceny tworzone przez użytkowników. Obrazy nie są moderowane automatycznie — zablokuj scenę, aby ukryć ją wszędzie."
        />
      </Box>
      <Box mb="16px">
        <AdminFilterChips
          label="Status scen"
          options={FILTERS.map((f) => ({ key: f.key, label: `${f.label} (${data.counts[f.key]})` }))}
          value={filter}
          onChange={(key) => {
            setFilter(key);
            setPage(1);
          }}
        />
      </Box>
      {actionError && (
        <Box role="alert" mb="12px" p="12px" bg="#f6e4e2" borderRadius="12px" fontSize="13px" color="#b23b3b">
          {actionError}
        </Box>
      )}
      {error ? (
        <Text color="#b23b3b">Błąd: {error}</Text>
      ) : loading ? (
        <Text color="#5c7069">Ładowanie…</Text>
      ) : scenes.length === 0 ? (
        <EmptyState title="Brak scen użytkowników" />
      ) : (
        <AdminTable
          columns={["", "Scena", "Właściciel", "Używana w", "Dodano", "Status", "Akcje"]}
          footer={`${scenes.length} z ${data.total} ${pluralPl(data.total, "sceny", "scen", "scen")}`}
        >
          {scenes.map((scene) => {
            const usage = usageParts(scene.usage);
            return (
              <Table.Row key={scene.id} _hover={{ bg: "#f6f1e8" }}>
                <Table.Cell>
                  <Box w="44px" borderRadius="6px" overflow="hidden">
                    <SceneAvatar
                      avatar={scene.avatar}
                      fallbackInitial={scene.name.charAt(0).toUpperCase()}
                      className="aspect-[4/5] w-full"
                      initialClassName="text-[18px]"
                    />
                  </Box>
                </Table.Cell>
                <Table.Cell color="#1e2e27">
                  <Text fontWeight="600">{scene.name}</Text>
                  {scene.organizer_role && (
                    <Text fontSize="12px" color="#5c7069">
                      Rola: {scene.organizer_role}
                    </Text>
                  )}
                </Table.Cell>
                <Table.Cell color="#1e2e27" fontSize="13px">
                  {scene.owner_name}
                </Table.Cell>
                <Table.Cell color="#1e2e27" fontSize="13px">
                  {usage.length > 0 ? usage.join(", ") : "—"}
                </Table.Cell>
                <Table.Cell color="#1e2e27" fontSize="13px" whiteSpace="nowrap">
                  {dayjs(scene.created_at).format("DD.MM.YYYY")}
                </Table.Cell>
                <Table.Cell>
                  <Badge colorPalette={scene.blocked ? "red" : "green"}>{scene.blocked ? "Zablokowana" : "Aktywna"}</Badge>
                </Table.Cell>
                <Table.Cell>
                  <Flex gap="8px">
                    {scene.blocked ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={unblockingId === scene.id}
                        onClick={() => void unblock(scene)}
                      >
                        Odblokuj
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" colorPalette="red" onClick={() => openBlock(scene)}>
                        Zablokuj
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      colorPalette="red"
                      aria-label={`Usuń scenę ${scene.name}`}
                      onClick={() => openDelete(scene)}
                    >
                      Usuń
                    </Button>
                  </Flex>
                </Table.Cell>
              </Table.Row>
            );
          })}
        </AdminTable>
      )}
      <Pagination page={page} size={PAGE_SIZE} total={data.total} onPageChange={setPage} />
      <ConfirmDialog
        open={toBlock !== null}
        onClose={() => setToBlock(null)}
        onConfirm={() => void confirmBlock()}
        title="Zablokować scenę?"
        message={toBlock ? blockMessage(toBlock) : ""}
        confirmLabel="Zablokuj"
        loading={blocking}
        error={blockError}
      />
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
        title="Usunąć scenę?"
        message={toDelete ? `${deleteConfirmBody(toDelete.name, toDelete.usage)} Właściciel: ${toDelete.owner_name}.` : ""}
        loading={deleting}
        error={deleteError}
      />
    </Box>
  );
}
