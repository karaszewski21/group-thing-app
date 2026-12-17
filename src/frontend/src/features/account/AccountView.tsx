import type { WantResponse } from "../../api/wants";
import { Link } from "../../routing/navigation";
import { useChatBlocks } from "../../hooks/useChatSafety";
import { useMyPlan } from "../../hooks/useMyPlan";
import { useMyPoints } from "../../hooks/useMyPoints";
import { useMyReservations } from "../../hooks/useMyReservations";
import { useWants } from "../../hooks/useWants";
import { pluralPl } from "../../utils/plural";
import { ListCard } from "../../components/shared/appComponents";
import { capitalize, ITEM_MODE_TONE, ITEM_MODES } from "../../utils/appHelpers";
import { LogoutIcon } from "../../components/shared/appIcons";
import { ARCHIVE_PATH, BLOCKED_PATH, INBOX_PATH } from "../../routing/messagesPaths";
import { viewPath } from "../../routing/paths";
import { useAppData } from "../panel/appDataStore";
import { PointsTiles } from "../points/PointsTiles";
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

export function AccountView() {
  const { items, itemModes, myGroups, logout } = useAppData();
  const { data: reservations, loading: reservationsLoading } = useMyReservations();
  const { data: wants, loading: wantsLoading, error: wantsError } = useWants();
  const { data: points } = useMyPoints();
  const { data: plan } = useMyPlan();
  const { data: blocks, loading: blocksLoading, error: blocksError } = useChatBlocks();

  return (
    <>
      <Link
        to={viewPath("points")}
        aria-label={`Moje punkty: ${points?.balance ?? "–"} punktów, ${points?.reputation ?? "–"} reputacji`}
        className="mb-4 block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        <PointsTiles balance={points?.balance} reputation={points?.reputation} />
      </Link>

      <section aria-labelledby="konto-rzeczy" className="mb-6">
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

      <section aria-labelledby="konto-wiadomosci" className="mb-6">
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

      <section aria-labelledby="konto-ustawienia" className="mt-6">
        <h2 id="konto-ustawienia" className={ACCOUNT_MAIN_SECTION_LABEL}>
          Ustawienia
        </h2>
        <div className="mb-3">
          <ListCard rows={[{ label: "Powiadomienia e-mail", to: viewPath("settings") }]} />
        </div>
        <button
          type="button"
          onClick={logout}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-line bg-paper text-base font-extrabold text-danger hover:bg-danger-soft"
        >
          <LogoutIcon /> Wyloguj się
        </button>
      </section>

      <AccountInfoSection />
    </>
  );
}
