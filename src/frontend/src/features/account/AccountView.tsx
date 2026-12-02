import type { WantResponse } from "../../api/wants";
import { Link } from "../../routing/navigation";
import { useMyOrganization } from "../../hooks/useMyOrganization";
import { useMyPoints } from "../../hooks/useMyPoints";
import { useMyReservations } from "../../hooks/useMyReservations";
import { useWants } from "../../hooks/useWants";
import { pluralPl } from "../../utils/plural";
import { ListCard } from "../../components/shared/appComponents";
import { BuildingIcon, LogoutIcon } from "../../components/shared/appIcons";
import { appearancePath, viewPath } from "../../routing/paths";
import { useAppData } from "../panel/appDataStore";
import { PointsTiles } from "../points/PointsTiles";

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
  const { profile, organizationSlug, items, myGroups, logout } = useAppData();
  const { data: organization } = useMyOrganization();
  const { data: reservations, loading: reservationsLoading } = useMyReservations();
  const { data: wants, loading: wantsLoading, error: wantsError } = useWants();
  const { data: points } = useMyPoints();

  return (
    <>
      <Link
        to={viewPath("points")}
        aria-label={`Moje punkty: ${points?.balance ?? "–"} punktów, ${points?.reputation ?? "–"} reputacji`}
        className="mb-4 block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        <PointsTiles balance={points?.balance} reputation={points?.reputation} />
      </Link>

      <ListCard
        rows={[
          { label: "Mój profil", to: profile ? `/${profile.party_id}` : viewPath("profile") },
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

      <section aria-labelledby="konto-organizacja" className="mt-6">
        <h2 id="konto-organizacja" className={SECTION_LABEL}>
          Moja organizacja
        </h2>
        {organizationSlug === null ? (
          <div className="flex flex-col gap-3 rounded-3xl border-[1.5px] border-dashed border-line-strong bg-paper p-5">
            <div className="flex items-center gap-3.5">
              <span className="flex h-13 w-13 flex-none items-center justify-center rounded-[18px] bg-accent-soft text-accent-fg">
                <BuildingIcon c="currentColor" />
              </span>
              <span>
                <span className="block text-[17px] font-extrabold text-ink">Nie masz jeszcze organizacji</span>
                <span className="block text-sm leading-snug text-ink-soft">
                  Prowadzisz zajęcia albo grupę wymiany? Załóż własną stronę.
                </span>
              </span>
            </div>
            <Link
              to="/organization"
              className="flex min-h-12 items-center justify-center rounded-full bg-primary text-[15px] font-extrabold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              Załóż organizację
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <Link
              to={`/${organizationSlug}`}
              className="flex items-center gap-3.5 rounded-3xl bg-primary p-4 text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              <span className="flex h-13 w-13 flex-none items-center justify-center rounded-[18px] bg-paper text-primary-fg">
                <BuildingIcon c="currentColor" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-[19px] font-extrabold">
                  {organization?.name ?? organizationSlug}
                </span>
                <span className="block text-[13px] opacity-90">Zobacz stronę</span>
              </span>
            </Link>
            <ListCard
              rows={[
                { label: "Wygląd strony", to: appearancePath(organizationSlug) },
                { label: "Nazwa organizacji", to: appearancePath(organizationSlug, "name") },
              ]}
            />
          </div>
        )}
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
