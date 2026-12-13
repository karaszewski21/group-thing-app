import { Box, Table, Text } from "@chakra-ui/react";
import { useState } from "react";
import { PAGE_SIZE } from "../../api/pagination";
import { AdminTable } from "../../components/shared/AdminTable";
import { EmptyState } from "../../components/shared/EmptyState";
import { Pagination } from "../../components/shared/Pagination";
import { useModerationTerms } from "../../hooks/useModerationTerms";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { AdminPageHeader } from "./AdminPageHeader";

function EmptyCell() {
  return (
    <Text as="span" color="#8a9a92" fontStyle="italic">
      —
    </Text>
  );
}

/** ADMIN-only, read-only overview of the latest Terms across every Circle,
 * latest first, with their place, active signups (guardians and children)
 * and taken/total places. */
export function AdminTermsPage() {
  const [page, setPage] = useState(1);
  const { data: terms, total, loading, error } = useModerationTerms(page);

  return (
    <Box>
      <Box mb="24px">
        <AdminPageHeader title="Terminy" subtitle="Terminy wszystkich kręgów, od najnowszych" />
      </Box>
      {error ? (
        <Text color="#b23b3b">Błąd: {error}</Text>
      ) : loading ? (
        <Text color="#5c7069">Ładowanie…</Text>
      ) : terms.length === 0 ? (
        <EmptyState title="Brak terminów" />
      ) : (
        <AdminTable
          columns={["Data", "Grupa", "Opis", "Miejsce", "Zapisani", "Dzieci", "Miejsca"]}
          footer={`${terms.length} z ${total} ${pluralPl(total, "terminu", "terminów", "terminów")}`}
        >
          {terms.map((term) => (
            <Table.Row key={term.id} _hover={{ bg: "#f6f1e8" }}>
              <Table.Cell fontWeight="500" color="#1e2e27" whiteSpace="nowrap">
                {dayjs(term.occurs_on).format("D MMM YYYY, HH:mm")}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px">
                {term.group_name}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px">
                {term.description ?? (
                  <Text as="span" color="#8a9a92" fontStyle="italic">
                    Brak opisu
                  </Text>
                )}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px">
                {term.location ? (
                  <Text fontWeight="500">{term.location.label}</Text>
                ) : (
                  <EmptyCell />
                )}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px">
                {term.attendee_count}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px">
                {term.child_count}
              </Table.Cell>
              <Table.Cell color="#1e2e27" fontSize="13px" whiteSpace="nowrap">
                {term.capacity != null ? `${term.attendee_count} / ${term.capacity}` : <EmptyCell />}
              </Table.Cell>
            </Table.Row>
          ))}
        </AdminTable>
      )}
      <Pagination page={page} size={PAGE_SIZE} total={total} onPageChange={setPage} />
    </Box>
  );
}
