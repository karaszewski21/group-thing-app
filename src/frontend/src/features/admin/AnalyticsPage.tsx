import { useId, useState, type ReactNode } from "react";
import type {
  ActivationCohort,
  ActiveUsers,
  AnalyticsKpi,
  AnalyticsMarket,
  AnalyticsPeriodDays,
  AnalyticsSearch,
  AnalyticsTraffic,
  VisitFunnelSteps,
} from "../../api/analytics";
import { Skeleton } from "../../components/shared/Skeleton";
import { useAdminAnalytics } from "../../hooks/useAdminAnalytics";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { ColumnChart } from "../analytics/charts/ColumnChart";
import { FunnelBars } from "../analytics/charts/FunnelBars";
import { Sparkline } from "../analytics/charts/Sparkline";
import {
  ACTIVATION_STEPS,
  ACTIVE_BY_ACTIONS_LABEL,
  KPI_TILES,
  changePercent,
  deltaArrow,
  deltaSpeech,
  deltaTone,
  formatCount,
  formatKpiValue,
  preciseShare,
  routeLabel,
  sharePercent,
  sourceLabel,
  type DeltaTone,
} from "../analytics/metrics";
import { AdminFilterChips } from "./AdminFilterChips";
import { AdminPageHeader } from "./AdminPageHeader";
import { resolveAnalyticsView, type AnalyticsReport, type AnalyticsView } from "./analyticsViewState";

const PERIODS: { key: string; label: string; days: AnalyticsPeriodDays }[] = [
  { key: "7", label: "7 dni", days: 7 },
  { key: "30", label: "30 dni", days: 30 },
  { key: "90", label: "90 dni", days: 90 },
];

const CARD = "rounded-[20px] border border-line bg-paper p-4 sm:px-5";
const MUTED = "text-[13px] text-ink-soft";
const FINE = "mt-2 text-[12px] leading-snug text-ink-soft";
const TH = "border-b border-line px-1.5 py-1.5 text-left text-[12px] font-extrabold text-ink-soft";
const TH_NUM = `${TH} text-right`;
const TD = "border-b border-line px-1.5 py-2 tabular-nums";
const TD_NUM = `${TD} text-right`;

const TONE_TEXT: Record<DeltaTone, string> = {
  better: "text-primary-fg",
  worse: "text-danger",
  neutral: "text-ink-soft",
};

const MARKET_MAX_DAYS = 15;
const COHORT_TOTAL_WEEKS = 4;

const E2_EMPTY = "Ruch, źródła wejść i wyszukiwanie pojawią się dzień po pierwszych zebranych wyświetleniach stron.";
const ACTIVATION_INTRO =
  "Z osób zarejestrowanych w ostatnich 4 pełnych tygodniach: ile w ciągu 30 dni od rejestracji doszło do kolejnego kroku.";
const VISIT_FUNNEL_INTRO =
  "Liczone w ramach jednej wizyty – wizyta z innego dnia nie łączy się z późniejszą rejestracją. Kroki liczymy niezależnie, więc rejestracji bywa więcej niż wejść na logowanie.";

function shortDay(day: string): string {
  return dayjs(day).format("D MMM");
}

/** „3–9 lis”, or „27 paź – 2 lis” across a month. */
function weekLabel(weekStart: string): string {
  const start = dayjs(weekStart);
  const end = start.add(6, "day");
  return start.month() === end.month()
    ? `${start.format("D")}–${end.format("D MMM")}`
    : `${start.format("D MMM")} – ${end.format("D MMM")}`;
}

function subtitle(report: AnalyticsReport, backfilling: boolean): string {
  const computed = dayjs.utc(report.computed_at).local();
  const day = computed.isSame(dayjs(), "day") ? "dziś" : computed.format("D MMM");
  const base = `Dane do ${dayjs(report.period.to).format("D MMMM YYYY")} · przeliczone ${day} o ${computed.format("HH:mm")}`;
  if (backfilling) return base;
  return `${base} · porównanie z ${shortDay(report.period.previous_from)} – ${shortDay(report.period.previous_to)}`;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={CARD}>
      <h2 id={id} className="m-0 mb-1 text-[16px] font-extrabold text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

interface KpiTileProps {
  kpi: AnalyticsKpi;
  label: string;
  note?: string;
  /** A line under the value, e.g. the visits split. */
  detail?: string;
  days: number;
}

function KpiTile({ kpi, label, note, detail, days }: KpiTileProps) {
  const tone = deltaTone(kpi.delta_pct, kpi.better);
  return (
    <li className="min-w-0 rounded-[20px] border border-line bg-paper p-3.5">
      <p className="m-0 text-[12.5px] text-ink-soft">
        {label}
        {note && (
          <>
            {" "}
            <span className="text-[11px]">{note}</span>
          </>
        )}
      </p>
      <p className="m-0 mt-1 text-[26px] leading-tight font-extrabold text-ink">{formatKpiValue(kpi.code, kpi.value)}</p>
      {detail && <p className="m-0 text-[12px] text-ink-soft">{detail}</p>}
      <p className="m-0 text-[12.5px]">
        <span aria-hidden="true" className={`font-extrabold ${TONE_TEXT[tone]}`}>
          {deltaArrow(kpi.delta_pct)}
        </span>
        <span className="sr-only">{deltaSpeech(kpi.delta_pct)}</span>{" "}
        <span className="text-[11.5px] text-ink-soft">vs poprzednie {days} dni</span>
      </p>
      <Sparkline
        caption={`${label} – dziennie`}
        tone={tone}
        points={kpi.series.map((point) => ({ label: shortDay(point.day), value: point.value }))}
        formatValue={(value) => formatKpiValue(kpi.code, value)}
      />
    </li>
  );
}

function KpiGrid({ report }: { report: AnalyticsReport }) {
  return (
    <ul aria-label="Wskaźniki" className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
      {KPI_TILES.map((tile) => {
        const kpi = report.kpis.find((candidate) => candidate.code === tile.code);
        if (kpi === undefined) return null;
        const label =
          tile.code === "active_users_7d" && report.active_basis !== "events" ? ACTIVE_BY_ACTIONS_LABEL : tile.label;
        const audience = tile.code === "visits" ? report.visit_audience?.current : undefined;
        const detail = audience
          ? `Goście ${formatCount(audience.guest)} · zalogowani ${formatCount(audience.member)}`
          : undefined;
        return (
          <KpiTile key={tile.code} kpi={kpi} label={label} note={tile.note} detail={detail} days={report.period.days} />
        );
      })}
    </ul>
  );
}

function ActivationSection({ cohorts }: { cohorts: ActivationCohort[] }) {
  const byWeek = [...cohorts].sort((a, b) => a.week_start.localeCompare(b.week_start));
  const lastComplete = byWeek.filter((cohort) => !cohort.in_progress).slice(-COHORT_TOTAL_WEEKS);
  const steps = ACTIVATION_STEPS.map((step) => ({
    label: step.label,
    value: lastComplete.reduce((sum, cohort) => sum + cohort.steps[step.key], 0),
  }));
  return (
    <Card title="Lejek aktywacji">
      <FunnelBars caption={ACTIVATION_INTRO} steps={steps} withShares />
      <div className="mt-3.5 overflow-x-auto">
        <table className="w-full border-collapse text-[13px] text-ink">
          <thead>
            <tr>
              <th scope="col" className={TH}>
                Tydzień rejestracji
              </th>
              {ACTIVATION_STEPS.map((step) => (
                <th key={step.key} scope="col" className={TH_NUM}>
                  {step.column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byWeek.map((cohort) => (
              <tr key={cohort.week_start}>
                <th scope="row" className={`${TD} text-left font-normal whitespace-nowrap`}>
                  {weekLabel(cohort.week_start)}
                  {cohort.in_progress && (
                    <>
                      {" "}
                      <span className="ml-1 rounded-md bg-orange/15 px-1.5 py-px text-[11px] font-bold text-ink">w toku</span>
                    </>
                  )}
                </th>
                <td className={TD_NUM}>{formatCount(cohort.steps.signup)}</td>
                {ACTIVATION_STEPS.slice(1).map((step) => (
                  <td key={step.key} className={TD_NUM}>
                    {sharePercent(cohort.steps[step.key], cohort.steps.signup)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={FINE}>„w toku” – 30 dni od rejestracji jeszcze nie minęło, liczby mogą wzrosnąć.</p>
    </Card>
  );
}

function visitSteps(steps: VisitFunnelSteps) {
  return [
    { label: "Wejścia", value: steps.landing },
    { label: "Rzecz / spotkanie", value: steps.content_view },
    { label: "Logowanie / rejestracja", value: steps.auth_view },
    { label: "Rejestracja", value: steps.signup },
  ];
}

function VisitFunnelSection({ funnel, days }: { funnel: { current: VisitFunnelSteps; previous: VisitFunnelSteps }; days: number }) {
  return (
    <Card title="Lejek wizyty">
      <p className={`m-0 mb-3.5 ${MUTED}`}>{VISIT_FUNNEL_INTRO}</p>
      <div className="grid gap-5 md:grid-cols-2">
        <FunnelBars caption={`Ostatnie ${days} dni`} steps={visitSteps(funnel.current)} />
        <FunnelBars caption={`Poprzednie ${days} dni`} steps={visitSteps(funnel.previous)} />
      </div>
    </Card>
  );
}

function MarketSection({ market, days }: { market: AnalyticsMarket; days: number }) {
  const shown = market.series.slice(-MARKET_MAX_DAYS);
  const caption = days > MARKET_MAX_DAYS ? `Dziennie, ostatnie ${MARKET_MAX_DAYS} z ${days} dni.` : `Dziennie, ostatnie ${days} dni.`;
  const swaps = market.by_mode.SWAP.handovers;
  const modes = [
    { label: "Oddam", listed: market.by_mode.GIFT.listed, handovers: formatCount(market.by_mode.GIFT.handovers) },
    { label: "Wymienię", listed: market.by_mode.SWAP.listed, handovers: `${formatCount(swaps)} ${pluralPl(swaps, "wymiana", "wymiany", "wymian")}` },
    { label: "Za punkty", listed: market.by_mode.POINTS.listed, handovers: formatCount(market.by_mode.POINTS.handovers) },
  ];
  return (
    <Card title="Rynek wymian">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,600px)_1fr]">
        <ColumnChart
          caption={caption}
          series={[
            { label: "Wystawione", className: "fill-primary", swatchClassName: "bg-primary" },
            { label: "Zarezerwowane", className: "fill-teal", swatchClassName: "bg-teal" },
            { label: "Przekazane", className: "fill-accent", swatchClassName: "bg-accent" },
          ]}
          columns={shown.map((day) => ({ label: shortDay(day.day), values: [day.listed, day.reserved, day.handovers] }))}
        />
        <table className="w-full self-start border-collapse text-[13px] text-ink">
          <thead>
            <tr>
              <th scope="col" className={TH}>
                Tryb
              </th>
              <th scope="col" className={TH_NUM}>
                Wystawione
              </th>
              <th scope="col" className={TH_NUM}>
                Przekazane
              </th>
            </tr>
          </thead>
          <tbody>
            {modes.map((mode) => (
              <tr key={mode.label}>
                <th scope="row" className={`${TD} text-left font-normal`}>
                  {mode.label}
                </th>
                <td className={TD_NUM}>{formatCount(mode.listed)}</td>
                <td className={TD_NUM}>{mode.handovers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={FINE}>Wystawione liczymy z aktualnych ofert — rzeczy już przekazane mogą nie być ujęte w starszych dniach.</p>
    </Card>
  );
}

function LandingsSection({ routes }: { routes: AnalyticsTraffic["top_routes"] }) {
  return (
    <Card title="Najczęstsze wejścia">
      <p className={`m-0 mb-3 ${MUTED}`}>Strona, od której zaczęła się wizyta.</p>
      <table className="w-full border-collapse text-[13px] text-ink">
        <thead>
          <tr>
            <th scope="col" className={TH}>
              Strona
            </th>
            <th scope="col" className={TH_NUM}>
              Wejścia
            </th>
            <th scope="col" className={TH_NUM}>
              Zmiana
            </th>
          </tr>
        </thead>
        <tbody>
          {routes.map((row) => {
            const change = changePercent(row.landings, row.previous);
            return (
              <tr key={row.route}>
                <th scope="row" className={`${TD} text-left font-normal break-all`}>
                  {routeLabel(row.route)}
                </th>
                <td className={TD_NUM}>{formatCount(row.landings)}</td>
                <td className={`${TD_NUM} text-ink-soft`}>
                  {change === null ? (
                    "nowe"
                  ) : (
                    <>
                      <span aria-hidden="true">{deltaArrow(change, 0)}</span>
                      <span className="sr-only">{deltaSpeech(change, 0)}</span>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

function SourcesSection({ traffic, active }: { traffic: AnalyticsTraffic; active: ActiveUsers | null }) {
  const max = Math.max(1, ...traffic.top_sources.map((row) => row.visits));
  return (
    <Card title="Skąd przychodzą">
      <p className={`m-0 mb-3 ${MUTED}`}>Źródła z mniej niż 3 wizytami łączymy w „inne”.</p>
      <table className="w-full border-collapse text-[13px] text-ink">
        <thead>
          <tr>
            <th scope="col" className={TH}>
              Źródło
            </th>
            <th scope="col" className={TH}>
              <span className="sr-only">Udział</span>
            </th>
            <th scope="col" className={TH_NUM}>
              Wizyty
            </th>
          </tr>
        </thead>
        <tbody>
          {traffic.top_sources.map((row) => (
            <tr key={row.source}>
              <th scope="row" className={`${TD} text-left font-normal break-all`}>
                {sourceLabel(row.source)}
              </th>
              <td className={`${TD} w-2/5`}>
                <span
                  aria-hidden="true"
                  className="block h-2 rounded bg-primary-soft"
                  style={{ width: `${(row.visits / max) * 100}%` }}
                />
              </td>
              <td className={TD_NUM}>{formatCount(row.visits)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {traffic.campaigns.length > 0 && (
        <p className={FINE}>
          {`Kampanie: ${traffic.campaigns.map((row) => `${row.campaign} ${formatCount(row.visits)}`).join(" · ")}`}
        </p>
      )}
      {active && (
        <p className={FINE}>
          {`Aktywni wczoraj: ${formatCount(active.dau)} · w 7 dni: ${formatCount(active.wau)} · w 30 dni: ${formatCount(active.mau)} · powracający: ${formatCount(active.returning)}`}
        </p>
      )}
    </Card>
  );
}

function PhraseList({ title, phrases }: { title: string; phrases: AnalyticsSearch["top"] }) {
  return (
    <div>
      <h3 className="m-0 mb-1 text-[13px] font-extrabold text-ink">{title}</h3>
      {phrases.length === 0 ? (
        <p className={`m-0 ${MUTED}`}>Brak fraz.</p>
      ) : (
        <ol className="m-0 list-none p-0 text-[13px] text-ink">
          {phrases.map((row) => (
            <li key={row.phrase} className="flex justify-between gap-3 border-b border-line px-1.5 py-1.5">
              <span className="min-w-0 break-words">{row.phrase}</span>
              <span className="tabular-nums">{formatCount(row.count)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function SearchSection({ search }: { search: AnalyticsSearch }) {
  return (
    <Card title="Wyszukiwanie">
      <div className="mb-3 flex gap-7">
        <div>
          <p className="m-0 text-[12px] text-ink-soft">Wyszukiwania</p>
          <p className="m-0 text-[22px] font-extrabold text-ink">{formatCount(search.total)}</p>
        </div>
        <div>
          <p className="m-0 text-[12px] text-ink-soft">Bez wyników</p>
          <p className="m-0 text-[22px] font-extrabold text-danger">{preciseShare(search.zero, search.total)}</p>
        </div>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <PhraseList title="Najczęściej szukane" phrases={search.top} />
        <PhraseList title="Szukane bez wyników" phrases={search.top_zero} />
      </div>
      <p className={FINE}>
        Fraza pojawia się w statystykach dopiero, gdy wystąpi w co najmniej 3 różnych wizytach. Frazy z ciągami cyfr albo „@” są pomijane.
      </p>
    </Card>
  );
}

function Report({ view }: { view: Extract<AnalyticsView, { kind: "data" }> }) {
  const { report, backfill } = view;
  const days = report.period.days;
  const hasPageViews = report.funnel_visit !== null || report.traffic !== null || report.search !== null;
  return (
    <div aria-busy={view.refreshing} className={`flex flex-col gap-4.5 ${view.refreshing ? "opacity-60" : ""}`}>
      {backfill && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-orange/40 bg-orange/10 px-3.5 py-2.5 text-[13px] text-ink">
          <p className="m-0">
            ⏳ Liczymy historię:{" "}
            <b>
              {formatCount(backfill.done_days)} z {formatCount(backfill.total_days)} dni
            </b>
            . Starsze okresy uzupełnią się w ciągu kilku godzin.
          </p>
          <div
            role="progressbar"
            aria-label="Postęp liczenia historii"
            aria-valuemin={0}
            aria-valuemax={backfill.total_days}
            aria-valuenow={backfill.done_days}
            className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-orange/20"
          >
            <span className="block h-full bg-orange" style={{ width: `${(backfill.done_days / backfill.total_days) * 100}%` }} />
          </div>
        </div>
      )}
      <KpiGrid report={report} />
      <ActivationSection cohorts={report.funnel_activation} />
      {report.funnel_visit && <VisitFunnelSection funnel={report.funnel_visit} days={days} />}
      <MarketSection market={report.market} days={days} />
      {report.traffic && (
        <div className="grid gap-4.5 lg:grid-cols-2">
          <LandingsSection routes={report.traffic.top_routes} />
          <SourcesSection traffic={report.traffic} active={report.active} />
        </div>
      )}
      {report.search && <SearchSection search={report.search} />}
      {!hasPageViews && (
        <p className="m-0 rounded-[20px] border border-dashed border-line-strong p-4.5 text-center text-[13px] text-ink-soft">
          {E2_EMPTY}
        </p>
      )}
    </div>
  );
}

function LoadingReport() {
  return (
    <div className="flex flex-col gap-4.5">
      <p className="sr-only">Wczytywanie…</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-[20px] border border-line bg-paper p-3.5">
            <Skeleton className="h-3 w-3/5 rounded-md" />
            <Skeleton className="h-7 w-2/5 rounded-lg" />
            <Skeleton className="h-[30px] w-full rounded-md" />
          </div>
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-[20px]" />
    </div>
  );
}

/** ADMIN-only daily health check: KPI tiles against the previous period, the
 * activation and visit funnels, the market, landing pages, sources and
 * searches, for the last 7, 30 or 90 days up to yesterday. */
export function AnalyticsPage() {
  const [period, setPeriod] = useState<AnalyticsPeriodDays>(30);
  const analytics = useAdminAnalytics(period);
  const view = resolveAnalyticsView(analytics);

  let body: ReactNode;
  switch (view.kind) {
    case "loading":
      body = <LoadingReport />;
      break;
    case "error":
      body = (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="m-0 rounded-xl bg-danger-soft p-3 text-[13px] text-danger">
            {view.message}
          </p>
          <button
            type="button"
            onClick={() => void analytics.refetch()}
            className="min-h-10 rounded-full border-[1.5px] border-line bg-paper px-4 text-sm font-extrabold text-ink hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            Spróbuj ponownie
          </button>
        </div>
      );
      break;
    case "disabled":
      body = (
        <p className={`m-0 ${CARD} text-[14px] text-ink-soft`}>
          Analityka wyłączona — zbieranie i przeliczanie statystyk jest wyłączone na tym serwerze.
        </p>
      );
      break;
    case "empty":
      body = <p className={`m-0 ${CARD} text-[14px] text-ink-soft`}>Pierwsze liczby pojawią się po pierwszym przeliczeniu (do 15 minut).</p>;
      break;
    case "data":
      body = <Report view={view} />;
      break;
  }

  return (
    <div className="flex flex-col gap-5 font-sans text-ink">
      <AdminPageHeader
        title="Analityka"
        subtitle={view.kind === "data" ? subtitle(view.report, view.backfill !== null) : undefined}
        action={
          <AdminFilterChips
            label="Okres"
            options={PERIODS}
            value={`${period}`}
            onChange={(key) => setPeriod(PERIODS.find((option) => option.key === key)?.days ?? period)}
          />
        }
      />
      {body}
    </div>
  );
}
