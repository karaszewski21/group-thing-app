import { ArrowLeftRight, BarChart3, Eye, Footprints, Heart, Lock, Repeat, Users, type LucideIcon } from "lucide-react";
import { useId } from "react";
import type { OrganizationOwnerStats, OrganizationTraffic } from "../../api/organizations";
import { formatCount, sourceLabel } from "../analytics/metrics";
import { useMyOrganization } from "../../hooks/useMyOrganization";
import { useMyOrganizationStats } from "../../hooks/useOrganizationStats";
import { Link } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import { pluralPl } from "../../utils/plural";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const MUTED = "text-[15px] text-ink-soft";
const ALERT = "rounded-2xl bg-danger-soft px-3 py-2.5 text-sm text-danger";
const BUTTON = `inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-[22px] text-[15px] font-extrabold text-on-primary hover:brightness-95 ${FOCUS_RING}`;
const FOOTNOTE =
  "Duża liczba to wszystko od początku, zielona plakietka to ostatnie 30 dni. Uczestnicy to osoby zapisane na Twoje spotkania i wydarzenia, które już się odbyły, każda liczona raz. Powracający byli na 2 lub więcej spotkaniach. Rzeczy to te przekazane na Twoich spotkaniach i wydarzeniach.";

const TILES: {
  label: string;
  key: keyof Omit<OrganizationOwnerStats, "has_past_meetings" | "traffic">;
  Icon: LucideIcon;
  tint: string;
}[] = [
  { label: "Uczestnicy", key: "attendees", Icon: Users, tint: "bg-primary-soft" },
  { label: "Powracający", key: "returning", Icon: Repeat, tint: "bg-teal-soft" },
  { label: "Rzeczy oddane", key: "items_given", Icon: Heart, tint: "bg-accent-soft" },
  { label: "Rzeczy wymienione", key: "items_swapped", Icon: ArrowLeftRight, tint: "bg-sage-soft" },
];

/** `/organization/stats`: what happened at the owner's past meetings and
 * events, all time and in the last 30 days. Linked from Konto and „Mój plan”. */
export function OrganizationStatsView() {
  const organization = useMyOrganization();
  return (
    <div>
      <Link
        to={viewPath("account")}
        className={`mb-1.5 inline-block rounded-md text-sm font-extrabold text-primary-fg ${FOCUS_RING}`}
      >
        ‹ Konto
      </Link>
      <h1 className="mt-1 font-serif text-[28px] leading-tight font-extrabold tracking-tight text-ink">Statystyki</h1>
      {organization.data && (
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[14px] text-ink-soft">
          <span className="font-extrabold text-ink">{organization.data.name}</span>
          <span aria-hidden="true">·</span>
          <Lock aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.4} />
          widzisz je tylko Ty
        </p>
      )}
      <div className="mt-3.5">
        {organization.loading ? (
          <p className={MUTED}>Wczytywanie statystyk…</p>
        ) : organization.data === null && organization.error === null ? (
          <NoOrganization />
        ) : (
          <StatsContent />
        )}
      </div>
    </div>
  );
}

function NoOrganization() {
  return (
    <section className="flex flex-col items-center gap-3 rounded-[22px] border border-line bg-paper px-5 py-7 text-center">
      <p className="text-[15px] leading-snug text-ink-soft">Statystyki ma organizacja. Załóż ją, żeby je zobaczyć.</p>
      <Link to={viewPath("organization")} className={BUTTON}>
        Załóż organizację
      </Link>
    </section>
  );
}

function StatsContent() {
  const { data: stats, loading, error, refetch } = useMyOrganizationStats(true);
  if (loading) return <p className={MUTED}>Wczytywanie statystyk…</p>;
  if (error || !stats) {
    return (
      <p role="alert" className={ALERT}>
        {error ?? "Nie udało się wczytać statystyk."}{" "}
        <button type="button" onClick={() => void refetch()} className={`font-bold underline ${FOCUS_RING}`}>
          Spróbuj ponownie
        </button>
      </p>
    );
  }
  if (!stats.has_past_meetings) {
    return (
      <>
        <NoPastMeetings />
        {stats.traffic && <TrafficSection traffic={stats.traffic} />}
      </>
    );
  }
  return (
    <>
      <ul aria-label="Liczby" className="grid grid-cols-2 gap-2.5">
        {TILES.map(({ label, key, Icon, tint }) => (
          <li key={key} className="flex min-h-[150px] flex-col gap-1.5 rounded-[20px] border border-line bg-paper p-3.5">
            <span aria-hidden="true" className={`flex h-9 w-9 items-center justify-center rounded-[11px] text-ink ${tint}`}>
              <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className="text-[13.5px] font-extrabold text-ink-soft">{label}</span>
            <span className="font-serif text-[34px] leading-none font-extrabold text-ink">{stats[key].all_time}</span>
            <span className="self-start rounded-full bg-primary-soft px-2 py-0.5 text-[12px] font-extrabold text-primary-fg">
              +{stats[key].last_30_days} w 30 dni
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3.5 px-1 text-[12.5px] leading-snug text-ink-soft">{FOOTNOTE}</p>
      {stats.traffic && <TrafficSection traffic={stats.traffic} />}
    </>
  );
}

function NoPastMeetings() {
  return (
    <section
      aria-labelledby="stats-empty"
      className="flex flex-col items-center gap-3 rounded-[22px] border border-line bg-paper px-5 py-7 text-center"
    >
      <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-primary-soft text-primary-fg">
        <BarChart3 className="h-[30px] w-[30px]" strokeWidth={2.2} />
      </span>
      <h2 id="stats-empty" className="font-serif text-[20px] font-extrabold text-ink">
        Jeszcze nic tu nie ma
      </h2>
      <p className="text-[14.5px] leading-snug text-ink-soft">Statystyki pojawią się po Twoim pierwszym spotkaniu.</p>
      <Link to={viewPath("add/term")} className={BUTTON}>
        Dodaj spotkanie
      </Link>
    </section>
  );
}

/** „Twoja strona (90 dni)”: views, visits and where the visitors came from. */
function TrafficSection({ traffic }: { traffic: OrganizationTraffic }) {
  const headingId = useId();
  const sourcesId = useId();
  const tiles: { count: number; label: string; Icon: LucideIcon; tint: string }[] = [
    {
      count: traffic.page_views_90d,
      label: pluralPl(traffic.page_views_90d, "wyświetlenie strony", "wyświetlenia strony", "wyświetleń strony"),
      Icon: Eye,
      tint: "bg-primary-soft",
    },
    {
      count: traffic.visits_90d,
      label: pluralPl(traffic.visits_90d, "wizyta", "wizyty", "wizyt"),
      Icon: Footprints,
      tint: "bg-teal-soft",
    },
  ];
  const topVisits = Math.max(1, ...traffic.sources_90d.map((row) => row.visits));
  return (
    <section aria-labelledby={headingId} className="mt-5">
      <h2 id={headingId} className="mb-2.5 font-serif text-[20px] font-extrabold text-ink">
        Twoja strona (90 dni)
      </h2>
      <ul aria-label="Ruch na stronie" className="grid grid-cols-2 gap-2.5">
        {tiles.map(({ count, label, Icon, tint }) => (
          <li key={label} className="flex flex-col gap-1.5 rounded-[20px] border border-line bg-paper p-3.5">
            <span aria-hidden="true" className={`flex h-9 w-9 items-center justify-center rounded-[11px] text-ink ${tint}`}>
              <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className="font-serif text-[34px] leading-none font-extrabold text-ink">{formatCount(count)}</span>
            <span className="text-[13.5px] font-extrabold text-ink-soft">{label}</span>
          </li>
        ))}
      </ul>
      {traffic.sources_90d.length > 0 && (
        <>
          <h3 id={sourcesId} className="mt-3.5 mb-1.5 px-1 text-[13.5px] font-extrabold text-ink-soft">
            Skąd przychodzą odwiedzający
          </h3>
          <ul aria-labelledby={sourcesId} className="flex flex-col gap-1.5">
            {traffic.sources_90d.map((row) => (
              <li
                key={row.source}
                className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-2.5 rounded-[14px] border border-line bg-paper px-3 py-2.5 text-[14px] text-ink"
              >
                <span className="truncate">{sourceLabel(row.source)}</span>
                <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-line">
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${(row.visits / topVisits) * 100}%` }}
                  />
                </span>
                <span className="font-extrabold">{formatCount(row.visits)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
