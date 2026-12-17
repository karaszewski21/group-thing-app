import type { WantResponse } from "../../api/wants";
import { Link } from "../../routing/navigation";
import { useChatBlocks } from "../../hooks/useChatSafety";
import { useMyPlan } from "../../hooks/useMyPlan";
import { useMyReservations } from "../../hooks/useMyReservations";
import { useWants } from "../../hooks/useWants";
import { pluralPl } from "../../utils/plural";
import { ListCard } from "../../components/shared/appComponents";
import { capitalize, ITEM_MODE_TONE, ITEM_MODES } from "../../utils/appHelpers";
import { LogoutIcon } from "../../components/shared/appIcons";
import { ARCHIVE_PATH, BLOCKED_PATH, INBOX_PATH } from "../../routing/messagesPaths";
import { viewPath } from "../../routing/paths";
import { useAppData } from "../panel/appDataStore";
import { AccountHeaderCard } from "./AccountHeaderCard";
import { AccountInfoSection } from "./AccountInfoSection";
import { AccountProfileSection } from "./AccountProfileSection";
import { ACCOUNT_MAIN_SECTION_LABEL, ACCOUNT_SECTION_HEADING } from "./accountPageStyles";

/** "N rzeczy · M nowe dopasowania" over the active wants; "brak" without any.
 * The row shows no meta while loading or when loading failed. */
function wantsMeta(wants: WantResponse[]): string {
  const active = wants.filter((want) => want.status === "ACTIVE");
  if (active.length === 0) return "brak";
  const newMatches = active.reduce((sum, want) => sum + want.new_match_count, 0);
  const count = `${active.length} ${pluralPl(active.length, "rzecz", "rzeczy", "rzeczy")}`;
  if (newMatches === 0) return count;
  return `${count} · ${newMatches} ${pluralPl(newMatches, "nowe dopasowanie", "nowe dopasowania", "nowych dopasowań")}`;
}

/** One of two copies, so it can sit under Ustawienia on a phone and under
 * the profile card in a wide page's left column; `className` shows only one. */
function LogoutButton({ onClick, className }: { onClick: () => void; className: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${className} min-h-13 w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-line bg-paper text-base font-extrabold text-danger hover:bg-danger-soft`}
    >
      <LogoutIcon /> Wyloguj się
    </button>
  );
}

/** Two sections side by side once the page is wide enough, else stacked. */
const SECTION_PAIR = "flex flex-col gap-[22px] @3xl:grid @3xl:grid-cols-2 @3xl:items-start";

/** Konto: the profile and points card (a sticky left column on a wide page,
 * with logging out under it), then the own items, the Organization card,
 * the messages and account menus, settings (with logging out on a phone)
 * and the Informacje links. */
export function AccountView() {
  const { items, itemModes, myGroups, logout } = useAppData();
  const { data: reservations, loading: reservationsLoading } = useMyReservations();
  const { data: wants, loading: wantsLoading, error: wantsError } = useWants();
  const { data: plan } = useMyPlan();
  const { data: blocks, loading: blocksLoading, error: blocksError } = useChatBlocks();

  return (
    <div className="@container mx-auto w-full max-w-[1120px]">
      <h1 className="sr-only">Konto</h1>
      <div className="flex flex-col gap-[22px] @4xl:grid @4xl:grid-cols-[360px_minmax(0,1fr)] @4xl:items-start @4xl:gap-8">
        <div className="flex flex-col gap-3.5 @4xl:sticky @4xl:top-0">
          <AccountHeaderCard />
          <LogoutButton onClick={logout} className="hidden @4xl:flex" />
        </div>

        <div className="flex min-w-0 flex-col gap-[22px]">
          <section aria-labelledby="konto-rzeczy">
            <div className="mb-2.5 flex items-baseline justify-between gap-2.5">
              <h2 id="konto-rzeczy" className={ACCOUNT_SECTION_HEADING}>
                Moje rzeczy
              </h2>
              <Link
                to={viewPath("items")}
                className="rounded text-sm font-extrabold text-primary-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                Zobacz wszystkie{items.length > 0 ? ` (${items.length})` : ""}
              </Link>
            </div>
            <ul className="mb-2.5 grid grid-cols-3 gap-2.5">
              {ITEM_MODES.map((mode) => (
                <li key={mode}>
                  <Link
                    to={viewPath("items")}
                    className={`flex min-h-21 flex-col items-start justify-center rounded-[20px] px-3.5 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${ITEM_MODE_TONE[mode]}`}
                  >
                    <b className="font-serif text-[28px] leading-none font-extrabold">
                      {items.filter((item) => itemModes[item.id] === mode).length}
                    </b>
                    <span className="mt-1 text-[13px] font-extrabold">{capitalize(mode)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <ListCard
              rows={[
                {
                  label: "Zarezerwowane",
                  meta: reservationsLoading ? undefined : reservations.length > 0 ? String(reservations.length) : "brak",
                  to: viewPath("items/reserved"),
                },
                {
                  label: "Szukam",
                  meta: wantsLoading || wantsError !== null ? undefined : wantsMeta(wants),
                  to: viewPath("wanted"),
                },
              ]}
            />
          </section>

          <AccountProfileSection />

          <div className={SECTION_PAIR}>
            <section aria-labelledby="konto-wiadomosci">
              <h2 id="konto-wiadomosci" className={ACCOUNT_MAIN_SECTION_LABEL}>
                Wiadomości
              </h2>
              <ListCard
                rows={[
                  { label: "💬 Wiadomości", to: INBOX_PATH },
                  { label: "🗄️ Archiwum", to: ARCHIVE_PATH },
                  {
                    label: "🚫 Zablokowane osoby",
                    meta: blocksLoading || blocksError !== null ? undefined : blocks.length > 0 ? String(blocks.length) : "brak",
                    to: BLOCKED_PATH,
                  },
                ]}
              />
            </section>

            <section aria-labelledby="konto-moje">
              <h2 id="konto-moje" className={ACCOUNT_MAIN_SECTION_LABEL}>
                Moje
              </h2>
              <ListCard
                rows={[
                  { label: "Mój plan", meta: plan?.name, to: viewPath("plan") },
                  { label: "Moje lokalizacje", to: viewPath("places") },
                  { label: "Mój dom", to: viewPath("family") },
                  { label: "Moje grupy", meta: myGroups.length > 0 ? String(myGroups.length) : "brak", to: viewPath("groups") },
                  { label: "Moje terminy", to: viewPath("meetings") },
                  { label: "Moje sceny", to: viewPath("scenes") },
                ]}
              />
            </section>
          </div>

          <div className={SECTION_PAIR}>
            <section aria-labelledby="konto-ustawienia">
              <h2 id="konto-ustawienia" className={ACCOUNT_MAIN_SECTION_LABEL}>
                Ustawienia
              </h2>
              <div className="mb-3 @4xl:mb-0">
                <ListCard rows={[{ label: "Powiadomienia e-mail", to: viewPath("settings") }]} />
              </div>
              <LogoutButton onClick={logout} className="flex @4xl:hidden" />
            </section>

            <AccountInfoSection />
          </div>
        </div>
      </div>
    </div>
  );
}
