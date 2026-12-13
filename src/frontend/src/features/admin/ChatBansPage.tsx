import { Box, Button, Heading, Table, Text } from "@chakra-ui/react";
import { useState } from "react";
import type { ChatBanResponse } from "../../api/adminChat";
import type { ChatReportReason } from "../../api/conversations";
import { AdminTable } from "../../components/shared/AdminTable";
import { EmptyState } from "../../components/shared/EmptyState";
import { useAdminChatBans } from "../../hooks/useAdminChatBans";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";

const REASON_LABELS: Record<ChatReportReason, string> = {
  NATARCZYWY: "Natarczywe wiadomości",
  BOT: "Bot / konto automatyczne",
  SPAM: "Spam lub oszustwo",
};

const FOOTER_NOTE =
  "Zablokowane konto może czytać rozmowy, ale nie może pisać ani zaczynać nowych. Jego wcześniejsze wiadomości zostają.";

/** „Bot / konto automatyczne — 2 zgłoszenia”; the count is left out at 0 and „—” stands for neither. */
function reasonText(ban: ChatBanResponse): string {
  const parts: string[] = [];
  if (ban.reason !== null) parts.push(REASON_LABELS[ban.reason]);
  if (ban.reports_against_count > 0) {
    const n = ban.reports_against_count;
    parts.push(`${n} ${pluralPl(n, "zgłoszenie", "zgłoszenia", "zgłoszeń")}`);
  }
  return parts.length > 0 ? parts.join(" — ") : "—";
}

/** ADMIN-only list of the accounts banned from chat, each with „Odblokuj”. */
export function ChatBansPage() {
  const { data: bans, loading, error, unban } = useAdminChatBans();
  const [unbanningId, setUnbanningId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function lift(ban: ChatBanResponse) {
    setUnbanningId(ban.party_id);
    setActionError(null);
    try {
      await unban(ban.party_id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setUnbanningId(null);
    }
  }

  return (
    <Box>
      <Box mb="24px">
        <Heading as="h1" fontSize="24px" fontWeight="700" color="#0F172A">
          Zablokowane konta (czat)
        </Heading>
      </Box>
      {actionError && (
        <Box role="alert" mb="12px" p="12px" bg="#FEE2E2" borderRadius="8px" fontSize="13px" color="#991B1B">
          {actionError}
        </Box>
      )}
      {error ? (
        <Text color="red.500">Błąd: {error}</Text>
      ) : loading ? (
        <Text>Ładowanie…</Text>
      ) : bans.length === 0 ? (
        <>
          <EmptyState title="Brak zablokowanych kont" />
          <Text fontSize="13px" color="#64748B" mt="12px">
            {FOOTER_NOTE}
          </Text>
        </>
      ) : (
        <AdminTable columns={["Konto", "Od", "Powód / zgłoszenie", ""]} footer={FOOTER_NOTE}>
          {bans.map((ban) => (
            <Table.Row key={ban.party_id} _hover={{ bg: "#F8FAFC" }}>
              <Table.Cell color="#1E293B" fontWeight="700">
                {ban.name}
              </Table.Cell>
              <Table.Cell color="#334155" fontSize="13px" whiteSpace="nowrap">
                {dayjs.utc(ban.created_at).local().format("D MMM YYYY")}
              </Table.Cell>
              <Table.Cell color="#334155" fontSize="13px">
                {reasonText(ban)}
              </Table.Cell>
              <Table.Cell>
                <Button
                  size="sm"
                  variant="outline"
                  loading={unbanningId === ban.party_id}
                  onClick={() => void lift(ban)}
                >
                  Odblokuj
                </Button>
              </Table.Cell>
            </Table.Row>
          ))}
        </AdminTable>
      )}
    </Box>
  );
}
