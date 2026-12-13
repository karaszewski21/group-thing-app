import type { WantResponse } from "../../api/wants";
import { Link } from "../../routing/navigation";
import { useChatBlocks } from "../../hooks/useChatSafety";
import { useMyPlan } from "../../hooks/useMyPlan";
import { useMyPoints } from "../../hooks/useMyPoints";
import { useMyReservations } from "../../hooks/useMyReservations";
import { useWants } from "../../hooks/useWants";
import { pluralPl } from "../../utils/plural";
import { ListCard } from "../../components/shared/appComponents";
import { LogoutIcon } from "../../components/shared/appIcons";
import { ARCHIVE_PATH, BLOCKED_PATH, INBOX_PATH } from "../../routing/messagesPaths";
import { viewPath } from "../../routing/paths";
import { useAppData } from "../panel/appDataStore";
import { PointsTiles } from "../points/PointsTiles";
import { AccountProfileSection } from "./AccountProfileSection";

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

const SECTION_LABEL = "mb-2.5 text-[13px] font-extrabold tracking-[.12em] text-ink-soft uppercase";

export function AccountView() {
  const { items, myGroups, logout } = useAppData();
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

      <AccountProfileSection />

      <section aria-labelledby="konto-wiadomosci" className="mb-6">
        <h2 id="konto-wiadomosci" className={SECTION_LABEL}>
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

      <section aria-labelledby="konto-rzeczy" className="mt-6">
        <h2 id="konto-rzeczy" className={SECTION_LABEL}>
          Rzeczy
        </h2>
        <ListCard
          rows={[
            { label: "Moje rzeczy", meta: items.length > 0 ? String(items.length) : "brak", to: viewPath("items") },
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

      <section aria-labelledby="konto-ustawienia" className="mt-6">
        <h2 id="konto-ustawienia" className={SECTION_LABEL}>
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
    </>
  );
}
