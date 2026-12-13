import { Badge, Box, Button, Heading, HStack, Table, Text } from "@chakra-ui/react";
import { useState } from "react";
import type { ChatReportResponse, ChatReportStatus, ChatReportTab } from "../../api/adminChat";
import type { ChatReportReason } from "../../api/conversations";
import { AdminTable } from "../../components/shared/AdminTable";
import { ConfirmDialog } from "../../components/shared/ConfirmDialog";
import { EmptyState } from "../../components/shared/EmptyState";
import { useAdminChatReports } from "../../hooks/useAdminChatReports";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";

const REASON_LABELS: Record<ChatReportReason, string> = {
  NATARCZYWY: "Natarczywe wiadomości",
  BOT: "Bot / konto automatyczne",
  SPAM: "Spam lub oszustwo",
};

const OUTCOME_LABELS: Record<Exclude<ChatReportStatus, "NEW">, { label: string; palette: string }> = {
  BANNED: { label: "Zablokowano", palette: "red" },
  DISMISSED: { label: "Odrzucone", palette: "gray" },
};

const SNAPSHOT_LABEL = "Ostatnie wiadomości (kopia)";

function local(naiveUtc: string) {
  return dayjs.utc(naiveUtc).local();
}

/** ADMIN-only chat-report queue: „Nowe” with ban (after a confirm) and
 * dismiss per row, „Rozpatrzone” read-only with each outcome. */
export function ChatReportsPage() {
  const [tab, setTab] = useState<ChatReportTab>("NEW");
  const { data, loading, error, ban, dismiss } = useAdminChatReports(tab);
  const [toBan, setToBan] = useState<ChatReportResponse | null>(null);
  const [banning, setBanning] = useState(false);
  const [banError, setBanError] = useState<string | null>(null);
  const [dismissingId, setDismissingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function openBan(report: ChatReportResponse) {
    setBanError(null);
    setActionError(null);
    setToBan(report);
  }

  async function confirmBan() {
    if (toBan === null) return;
    setBanning(true);
    setBanError(null);
    try {
      await ban(toBan.id);
      setToBan(null);
    } catch (err) {
      setBanError(err instanceof Error ? err.message : String(err));
    } finally {
      setBanning(false);
    }
  }

  async function dismissReport(report: ChatReportResponse) {
    setDismissingId(report.id);
    setActionError(null);
    try {
      await dismiss(report.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setDismissingId(null);
    }
  }

  const tabs: { key: ChatReportTab; label: string }[] = [
    { key: "NEW", label: `Nowe (${data.counts.new})` },
    { key: "RESOLVED", label: "Rozpatrzone" },
  ];
  const reports = data.items;

  return (
    <Box>
      <Box mb="24px">
        <Heading as="h1" fontSize="24px" fontWeight="700" color="#0F172A">
          Zgłoszenia
        </Heading>
        <Text fontSize="14px" color="#64748B" mt="4px">
          Zgłoszenia osób z czatu. Blokada na czacie zabiera możliwość pisania i rozpatruje wszystkie nowe zgłoszenia tej osoby.
        </Text>
      </Box>
      <HStack gap="8px" mb="16px" flexWrap="wrap" role="group" aria-label="Status zgłoszeń">
        {tabs.map((t) => (
          <Button
            key={t.key}
            size="sm"
            variant={t.key === tab ? "solid" : "outline"}
            aria-pressed={t.key === tab}
            onClick={() => {
              setTab(t.key);
              setActionError(null);
            }}
          >
            {t.label}
          </Button>
        ))}
      </HStack>
      {actionError && (
        <Box role="alert" mb="12px" p="12px" bg="#FEE2E2" borderRadius="8px" fontSize="13px" color="#991B1B">
          {actionError}
        </Box>
      )}
      {error ? (
        <Text color="red.500">Błąd: {error}</Text>
      ) : loading ? (
        <Text>Ładowanie…</Text>
      ) : reports.length === 0 ? (
        <EmptyState title={tab === "NEW" ? "Brak nowych zgłoszeń" : "Brak rozpatrzonych zgłoszeń"} />
      ) : (
        <AdminTable
          columns={["Zgłoszony", "Powód", "Zgłaszający / komentarz", SNAPSHOT_LABEL, ""]}
          footer={`${reports.length} ${pluralPl(reports.length, "zgłoszenie", "zgłoszenia", "zgłoszeń")}`}
        >
          {reports.map((report) => (
            <Table.Row key={report.id} verticalAlign="top" _hover={{ bg: "#F8FAFC" }}>
              <Table.Cell color="#1E293B">
                <Text fontWeight="700">{report.reported_name}</Text>
                <Text fontSize="12px" color="#64748B">
                  {`${report.reports_against_count} ${pluralPl(report.reports_against_count, "zgłoszenie", "zgłoszenia", "zgłoszeń")}`}
                </Text>
              </Table.Cell>
              <Table.Cell>
                <Badge colorPalette={report.reason === "NATARCZYWY" ? "gray" : "red"}>{REASON_LABELS[report.reason]}</Badge>
              </Table.Cell>
              <Table.Cell color="#334155" fontSize="13px">
                <Text>{report.reporter_name}</Text>
                <Text color="#64748B">{report.comment ? `„${report.comment}”` : "(bez komentarza)"}</Text>
                <Text color="#64748B" whiteSpace="nowrap">
                  {local(report.created_at).format("D MMM, HH:mm")}
                </Text>
              </Table.Cell>
              <Table.Cell>
                <Box
                  as="ul"
                  aria-label={SNAPSHOT_LABEL}
                  tabIndex={0}
                  maxH="140px"
                  maxW="320px"
                  overflowY="auto"
                  p="8px 10px"
                  bg="#F8FAFC"
                  border="1px solid"
                  borderColor="#E2E8F0"
                  borderRadius="8px"
                  fontSize="12.5px"
                  color="#334155"
                  listStyleType="none"
                >
                  {report.snapshot.length === 0 ? (
                    <li>(brak wiadomości)</li>
                  ) : (
                    report.snapshot.map((entry, index) => (
                      <Box as="li" key={index} mb="4px">
                        {`${local(entry.created_at).format("DD.MM HH:mm")} — ${entry.body}`}
                      </Box>
                    ))
                  )}
                </Box>
              </Table.Cell>
              <Table.Cell>
                {report.status === "NEW" ? (
                  <Box display="flex" flexDirection="column" alignItems="flex-start" gap="6px">
                    <Button size="sm" colorPalette="red" onClick={() => openBan(report)}>
                      Zablokuj na czacie
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={dismissingId === report.id}
                      onClick={() => void dismissReport(report)}
                    >
                      Odrzuć
                    </Button>
                  </Box>
                ) : (
                  <Box>
                    <Badge colorPalette={OUTCOME_LABELS[report.status].palette}>
                      {OUTCOME_LABELS[report.status].label}
                    </Badge>
                    {report.resolved_at && (
                      <Text fontSize="12px" color="#64748B" mt="4px" whiteSpace="nowrap">
                        {local(report.resolved_at).format("D MMM, HH:mm")}
                      </Text>
                    )}
                  </Box>
                )}
              </Table.Cell>
            </Table.Row>
          ))}
        </AdminTable>
      )}
      <ConfirmDialog
        open={toBan !== null}
        onClose={() => setToBan(null)}
        onConfirm={() => void confirmBan()}
        title="Zablokować na czacie?"
        message={
          toBan
            ? `${toBan.reported_name} nie będzie mógł(a) pisać ani zaczynać rozmów. Wszystkie nowe zgłoszenia tej osoby zostaną rozpatrzone.`
            : ""
        }
        confirmLabel="Zablokuj"
        loading={banning}
        error={banError}
      />
    </Box>
  );
}
