import { Box, Table, Text } from "@chakra-ui/react";
import { useRef, useState } from "react";
import { PAGE_SIZE } from "../../api/pagination";
import { DeletedGroupRow } from "./moderation/DeletedGroupRow";
import { AdminTable } from "../../components/shared/AdminTable";
import { EmptyState } from "../../components/shared/EmptyState";
import { Pagination } from "../../components/shared/Pagination";
import { useModerationGroups } from "../../hooks/useModerationGroups";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { AdminFilterChips } from "./AdminFilterChips";
import { AdminPageHeader } from "./AdminPageHeader";

const STATUS_FILTERS: { deleted: boolean; label: string }[] = [
  { deleted: false, label: "Aktywne" },
  { deleted: true, label: "Usunięte" },
];

const ACTIVE_COLUMNS = ["Nazwa", "Organizator", "Członkowie", "Terminy", "Utworzono"];
const DELETED_COLUMNS = [...ACTIVE_COLUMNS, "Usunięto", "Usunął(-ęła)", "Akcje"];

/** ADMIN-only overview of every Circle in the system — organizer, member
 * count, term count, created date — for spotting empty or abandoned Circles.
 * The Usunięte view lists soft-deleted Circles with who deleted them and a
 * Przywróć action. */
export function AdminGroupsPage() {
  const [deleted, setDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const deletedFilterRef = useRef<HTMLButtonElement>(null);
  const { data: groups, total, loading, error, restore } = useModerationGroups(page, deleted);

  return (
    <Box>
      <Box mb="24px">
        <AdminPageHeader title="Grupy" subtitle="Wszystkie kręgi w aplikacji w jednym miejscu" />
      </Box>
      <Box mb="16px">
        <AdminFilterChips
          label="Status grup"
          options={STATUS_FILTERS.map((f) => ({ key: f.deleted ? "deleted" : "active", label: f.label }))}
          value={deleted ? "deleted" : "active"}
          onChange={(key) => {
            setDeleted(key === "deleted");
            setPage(1);
          }}
          firstRef={(key) => (key === "deleted" ? deletedFilterRef : undefined)}
        />
      </Box>
      {error ? (
        <Text color="#b23b3b">Błąd: {error}</Text>
      ) : loading ? (
        <Text color="#5c7069">Ładowanie…</Text>
      ) : groups.length === 0 ? (
        <EmptyState title={deleted ? "Brak usuniętych grup" : "Brak grup"} />
      ) : (
        <AdminTable
          columns={deleted ? DELETED_COLUMNS : ACTIVE_COLUMNS}
          footer={`${groups.length} z ${total} ${deleted ? "usuniętych " : ""}${pluralPl(total, "grupy", "grup", "grup")}`}
        >
          {groups.map((group) => (
            <Table.Row key={group.id} _hover={{ bg: "#f6f1e8" }}>
              <Table.Cell fontWeight="500" color="#1e2e27">
                {group.name}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px">
                {group.organizer_name ?? (
                  <Text as="span" color="#8a9a92" fontStyle="italic">
                    Brak organizatora
                  </Text>
                )}
                {group.organizer_email && (
                  <Text as="span" color="#8a9a92" fontSize="12px" ml="6px">
                    ({group.organizer_email})
                  </Text>
                )}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px">
                {group.member_count}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px">
                {group.term_count}
              </Table.Cell>
              <Table.Cell color="#5c7069" fontSize="13px">
                {dayjs(group.created_at).format("D MMM YYYY")}
              </Table.Cell>
              {deleted && (
                <DeletedGroupRow
                  group={group}
                  onRestore={() => restore(group.id)}
                  onRestored={() => deletedFilterRef.current?.focus()}
                />
              )}
            </Table.Row>
          ))}
        </AdminTable>
      )}
      <Pagination page={page} size={PAGE_SIZE} total={total} onPageChange={setPage} />
    </Box>
  );
}
