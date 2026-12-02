import { Badge, Box, Button, Heading, HStack, Table, Text } from "@chakra-ui/react";
import { useState } from "react";
import { PAGE_SIZE } from "../../api/pagination";
import type { AdminUserSceneResponse, SceneUsage } from "../../api/scenes";
import { AdminTable } from "../../components/shared/AdminTable";
import { ConfirmDialog } from "../../components/shared/ConfirmDialog";
import { EmptyState } from "../../components/shared/EmptyState";
import { Pagination } from "../../components/shared/Pagination";
import { useAdminUserScenes } from "../../hooks/useAdminUserScenes";
import dayjs from "../../utils/dayjs";
import { SceneAvatar } from "../scenes/SceneAvatar";

type Filter = "all" | "active" | "blocked";

const FILTERS: { key: Filter; blocked: boolean | null; label: string }[] = [
  { key: "all", blocked: null, label: "All" },
  { key: "active", blocked: false, label: "Active" },
  { key: "blocked", blocked: true, label: "Blocked" },
];

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** „2 groups” and „1 term” parts, empty when the scene is not used anywhere. */
function usageParts(usage: SceneUsage): string[] {
  const parts: string[] = [];
  if (usage.groups > 0) parts.push(plural(usage.groups, "group"));
  if (usage.terms > 0) parts.push(plural(usage.terms, "term"));
  return parts;
}

function blockMessage(scene: AdminUserSceneResponse) {
  const parts = usageParts(scene.usage);
  const subject = `„${scene.name}” by ${scene.owner_name}`;
  return parts.length === 0
    ? `${subject} is not used anywhere. The owner sees it as blocked and cannot assign it.`
    : `${subject} is used in ${parts.join(" and ")}. They will show the group or default scene instead. The owner sees it as blocked and cannot assign it.`;
}

/** ADMIN-only: every user-created scene, newest first, filterable by status,
 * with Block (after a confirm naming the owner and usage) and Unblock. */
export function UserScenesPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const blocked = FILTERS.find((f) => f.key === filter)?.blocked ?? null;
  const { data, loading, error, setBlocked } = useAdminUserScenes(blocked, page);
  const [toBlock, setToBlock] = useState<AdminUserSceneResponse | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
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
        <Heading as="h1" fontSize="24px" fontWeight="700" color="#0F172A">
          User scenes
        </Heading>
        <Text fontSize="14px" color="#64748B" mt="4px">
          Scenes created by users. Images are not moderated automatically — block a scene to hide it everywhere.
        </Text>
      </Box>
      <HStack gap="8px" mb="16px" flexWrap="wrap" role="group" aria-label="Scene status">
        {FILTERS.map((f) => (
          <Button
            key={f.key}
            size="sm"
            variant={f.key === filter ? "solid" : "outline"}
            aria-pressed={f.key === filter}
            onClick={() => {
              setFilter(f.key);
              setPage(1);
            }}
          >
            {`${f.label} (${data.counts[f.key]})`}
          </Button>
        ))}
      </HStack>
      {actionError && (
        <Box role="alert" mb="12px" p="12px" bg="#FEE2E2" borderRadius="8px" fontSize="13px" color="#991B1B">
          {actionError}
        </Box>
      )}
      {error ? (
        <Text color="red.500">Error: {error}</Text>
      ) : loading ? (
        <Text>Loading...</Text>
      ) : scenes.length === 0 ? (
        <EmptyState title="No user scenes" />
      ) : (
        <AdminTable
          columns={["", "Scene", "Owner", "Used in", "Created", "Status", "Actions"]}
          footer={`Showing ${scenes.length} of ${data.total} ${data.total === 1 ? "scene" : "scenes"}`}
        >
          {scenes.map((scene) => {
            const usage = usageParts(scene.usage);
            return (
              <Table.Row key={scene.id} _hover={{ bg: "#F8FAFC" }}>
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
                <Table.Cell color="#1E293B">
                  <Text fontWeight="600">{scene.name}</Text>
                  {scene.organizer_role && (
                    <Text fontSize="12px" color="#64748B">
                      Rola: {scene.organizer_role}
                    </Text>
                  )}
                </Table.Cell>
                <Table.Cell color="#334155" fontSize="13px">
                  {scene.owner_name}
                </Table.Cell>
                <Table.Cell color="#334155" fontSize="13px">
                  {usage.length > 0 ? usage.join(", ") : "—"}
                </Table.Cell>
                <Table.Cell color="#334155" fontSize="13px" whiteSpace="nowrap">
                  {dayjs(scene.created_at).format("YYYY-MM-DD")}
                </Table.Cell>
                <Table.Cell>
                  <Badge colorPalette={scene.blocked ? "red" : "green"}>{scene.blocked ? "Blocked" : "Active"}</Badge>
                </Table.Cell>
                <Table.Cell>
                  {scene.blocked ? (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={unblockingId === scene.id}
                      onClick={() => void unblock(scene)}
                    >
                      Unblock
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" colorPalette="red" onClick={() => openBlock(scene)}>
                      Block
                    </Button>
                  )}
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
        title="Block this scene?"
        message={toBlock ? blockMessage(toBlock) : ""}
        confirmLabel="Block"
        loading={blocking}
        error={blockError}
      />
    </Box>
  );
}
