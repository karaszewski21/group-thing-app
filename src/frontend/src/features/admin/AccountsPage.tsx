import { Badge, Box, Table, Text } from "@chakra-ui/react";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import type { AdminAccountResponse } from "../../api/adminAccounts";
import { PAGE_SIZE } from "../../api/pagination";
import { AdminTable } from "../../components/shared/AdminTable";
import { EmptyState } from "../../components/shared/EmptyState";
import { Pagination } from "../../components/shared/Pagination";
import { useAdminAccounts } from "../../hooks/useAdminAccounts";
import { Link } from "../../routing/navigation";
import { ownerPagePath } from "../../routing/paths";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { AdminPageHeader } from "./AdminPageHeader";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const FIELD = `min-h-12 rounded-full border-[1.5px] border-line bg-paper text-[15px] text-ink ${FOCUS_RING}`;
const LINK = `font-semibold text-primary underline-offset-2 hover:underline ${FOCUS_RING}`;

/** Every account has READ and EDIT, so only the extra permissions are shown. */
const DEFAULT_PERMISSIONS = new Set(["READ", "EDIT"]);

function signInMethods(account: AdminAccountResponse): string {
  const methods: string[] = [];
  if (account.has_password) methods.push("Hasło");
  if (account.has_google) methods.push("Google");
  return methods.length > 0 ? methods.join(", ") : "—";
}

function AccountRow({ account }: { account: AdminAccountResponse }) {
  const extraPermissions = account.permissions.filter((p) => !DEFAULT_PERMISSIONS.has(p));
  return (
    <Table.Row _hover={{ bg: "#f6f1e8" }}>
      <Table.Cell color="#1e2e27">
        <Link to={ownerPagePath({ slug: null, party_id: account.party_id })} className={LINK}>
          {account.display_name}
        </Link>
        <Text fontSize="12px" color="#5c7069">
          {account.email ?? "brak e-maila"}
        </Text>
      </Table.Cell>
      <Table.Cell>
        {account.email === null ? (
          "—"
        ) : (
          <Badge colorPalette={account.email_verified ? "green" : "gray"}>
            {account.email_verified ? "Potwierdzony" : "Niepotwierdzony"}
          </Badge>
        )}
      </Table.Cell>
      <Table.Cell color="#1e2e27" fontSize="13px">
        {signInMethods(account)}
      </Table.Cell>
      <Table.Cell>
        {extraPermissions.length > 0 ? (
          <Box display="flex" gap="4px" flexWrap="wrap">
            {extraPermissions.map((permission) => (
              <Badge key={permission} colorPalette={permission === "ADMIN" ? "red" : "purple"}>
                {permission}
              </Badge>
            ))}
          </Box>
        ) : (
          "—"
        )}
      </Table.Cell>
      <Table.Cell color="#1e2e27" fontSize="13px">
        {account.organization ? (
          <Link to={ownerPagePath({ slug: account.organization.slug, party_id: account.party_id })} className={LINK}>
            {account.organization.name}
          </Link>
        ) : (
          "—"
        )}
      </Table.Cell>
      <Table.Cell color="#1e2e27" fontSize="13px" whiteSpace="nowrap">
        {dayjs(account.created_at).format("DD.MM.YYYY")}
      </Table.Cell>
    </Table.Row>
  );
}

/** ADMIN-only `/admin/users`: every registered account, newest first, with a
 * search by name or e-mail, sign-in methods, extra permissions and the
 * Organization the person owns. Read-only. */
export function AccountsPage() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, loading, error } = useAdminAccounts(search, page);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const accounts = data.items;

  return (
    <Box>
      <Box mb="24px">
        <AdminPageHeader title="Konta" subtitle="Wszystkie zarejestrowane konta, od najnowszych." />
      </Box>
      <Box mb="16px">
        <label
          className={`${FIELD} flex items-center gap-2 px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring`}
        >
          <Search size={16} aria-hidden="true" className="flex-none text-ink-soft" />
          <span className="sr-only">Szukaj kont</span>
          <input
            type="search"
            placeholder="Szukaj po nazwie lub e-mailu…"
            value={searchInput}
            maxLength={100}
            onChange={(e) => setSearchInput(e.target.value)}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-soft"
          />
        </label>
      </Box>
      {error ? (
        <Text role="alert" color="#b23b3b">
          Błąd: {error}
        </Text>
      ) : loading ? (
        <Text color="#5c7069">Ładowanie…</Text>
      ) : accounts.length === 0 ? (
        <EmptyState title={search.trim() ? "Brak kont pasujących do wyszukiwania" : "Brak kont"} />
      ) : (
        <AdminTable
          columns={["Konto", "E-mail", "Logowanie", "Uprawnienia", "Organizacja", "Dołączył(a)"]}
          footer={`${accounts.length} z ${data.total} ${pluralPl(data.total, "konta", "kont", "kont")}`}
        >
          {accounts.map((account) => (
            <AccountRow key={account.party_id} account={account} />
          ))}
        </AdminTable>
      )}
      <Pagination page={page} size={PAGE_SIZE} total={data.total} onPageChange={setPage} />
    </Box>
  );
}
