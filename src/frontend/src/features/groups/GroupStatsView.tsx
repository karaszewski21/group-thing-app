import { useEffect, useId, useRef, type ReactNode } from "react";
import type { GroupStatsLast90Days, GroupStatsSource, GroupStatsTerm } from "../../api/groups";
import { useGroupStats } from "../../hooks/useGroupStats";
import { Link, notFound, useAppHash } from "../../routing/navigation";
import { groupDetailsPath, viewPath } from "../../routing/paths";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { formatCount, sharePercent, sourceLabel } from "../analytics/metrics";
import { resolveGroupStatsView, type GroupStatsReport } from "./groupStatsViewState";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const MUTED = "text-[15px] text-ink-soft";
const ALERT = "rounded-2xl bg-danger-soft px-3 py-2.5 text-sm text-danger";
const CARD = "mb-3 rounded-[22px] border border-line bg-paper p-4";
const CARD_TITLE = "mb-2.5 font-serif text-[17px] font-extrabold text-ink";
const SOURCES_FOOTNOTE =
  "Źródło to strona, z której ktoś kliknął link do Twojej grupy lub spotkania. Pojedyncze wejścia łączymy w „inne”.";
const TERM_HASH = "#term-";

/** Forms of a count's label: 1, 2–4 (not 12–14), and the rest. */
type Forms = [one: string, few: string, many: string];

const LAST_MEETING_LABELS = {
  views: ["obejrzała", "obejrzały", "obejrzało"],
  rsvps: ["zapisała się", "zapisały się", "zapisało się"],
  attended: ["przyszła", "przyszły", "przyszło"],
  handovers: ["rzecz znalazła dom", "rzeczy znalazły dom", "rzeczy znalazło dom"],
} satisfies Record<string, Forms>;

const LAST_90_LABELS = {
  views: ["wyświetlenie", "wyświetlenia", "wyświetleń"],
  rsvps: ["zapis", "zapisy", "zapisów"],
  attended: ["obecny", "obecnych", "obecnych"],
  returning_attendees: ["powracający", "powracających", "powracających"],
  handovers: ["rzecz znalazła nowy dom", "rzeczy znalazły nowy dom", "rzeczy znalazło nowy dom"],
} satisfies Record<string, Forms>;

function formLabel(n: number, [one, few, many]: Forms): string {
  return pluralPl(n, one, few, many);
}

/** `/groups/:groupId/stats`: a led group's meetings, the last 90 days and
 * where its guests come from, for the group's organizers only. */
export function GroupStatsView({ groupId }: { groupId: string }) {
  const stats = useGroupStats(groupId);
  const view = resolveGroupStatsView(stats);

  switch (view.kind) {
    case "notFound":
      return notFound();
    case "loading":
      return (
        <StatsHeader groupId={groupId} groupName={null}>
          <p className={MUTED}>Wczytywanie statystyk…</p>
        </StatsHeader>
      );
    case "forbidden":
      return (
        <StatsHeader groupId={groupId} groupName={null}>
          <section className="flex flex-col items-start gap-2 rounded-[22px] border border-line bg-paper px-4 py-5">
            <p className="text-[15px] leading-snug text-ink">{view.message}</p>
            <Link to={viewPath("groups")} className={`rounded text-sm font-extrabold text-primary-fg ${FOCUS_RING}`}>
              ‹ Moje grupy
            </Link>
          </section>
        </StatsHeader>
      );
    case "error":
      return (
        <StatsHeader groupId={groupId} groupName={null}>
          <p role="alert" className={ALERT}>
            {view.message}{" "}
            <button type="button" onClick={() => void stats.refetch()} className={`font-bold underline ${FOCUS_RING}`}>
              Spróbuj ponownie
            </button>
          </p>
        </StatsHeader>
      );
    case "disabled":
      return (
        <StatsHeader groupId={groupId} groupName={null}>
          <p className={MUTED}>Statystyki są chwilowo wyłączone.</p>
        </StatsHeader>
      );
    case "empty":
      return (
        <StatsHeader groupId={groupId} groupName={view.group?.name ?? null}>
          <p className={MUTED}>Statystyki liczymy raz na dobę. Wróć jutro.</p>
        </StatsHeader>
      );
    case "data":
      return (
        <StatsHeader groupId={groupId} groupName={view.report.group.name}>
          <StatsReport report={view.report} />
        </StatsHeader>
      );
  }
}

function StatsHeader({
  groupId,
  groupName,
  children,
}: {
  groupId: string;
  groupName: string | null;
  children: ReactNode;
}) {
  return (
    <div>
      <Link
        to={groupDetailsPath(groupId)}
        className={`mb-1.5 inline-block rounded-md text-sm font-extrabold text-primary-fg ${FOCUS_RING}`}
      >
        ← {groupName ?? "Grupa"}
      </Link>
      <h1 className="mt-1 font-serif text-[28px] leading-tight font-extrabold tracking-tight text-ink">Statystyki</h1>
      {groupName && <p className="mt-1 text-[14px] text-ink-soft">{groupName} · dane do wczoraj</p>}
      <div className="mt-3.5">{children}</div>
    </div>
  );
}

function StatsReport({ report }: { report: GroupStatsReport }) {
  const [lastMeeting] = report.terms;
  return (
    <>
      {lastMeeting ? (
        <LastMeetingCard meeting={lastMeeting} />
      ) : (
        <section className={CARD}>
          <p className="text-[15px] text-ink-soft">Ta grupa nie miała jeszcze spotkań.</p>
        </section>
      )}
      <Last90DaysCard totals={report.last_90_days} />
      {report.sources.length > 0 && <SourcesCard sources={report.sources} />}
      {report.terms.length > 0 && <PastMeetingsCard terms={report.terms} />}
    </>
  );
}

/** At most one hint, the first that matches. The attendance hint waits for
 * the closed list: an open one may simply not be ticked yet. */
function meetingHint(meeting: GroupStatsTerm): string | null {
  const { views, rsvps, attended } = meeting;
  if (views !== null && views > 0 && rsvps / views < 0.1) {
    return `💡 Dużo osób ogląda, mało się zapisuje (${sharePercent(rsvps, views)}). Może warto doprecyzować opis spotkania, np. co będzie można przynieść?`;
  }
  if (meeting.attendance_closed && rsvps > 0 && attended / rsvps < 0.5) {
    return `💡 Sporo zapisanych nie przychodzi (${sharePercent(attended, rsvps)} obecnych). Przypomnienie dzień wcześniej może pomóc.`;
  }
  return null;
}

function LastMeetingCard({ meeting }: { meeting: GroupStatsTerm }) {
  const titleId = useId();
  const tiles: { key: keyof typeof LAST_MEETING_LABELS; value: number }[] = [
    ...(meeting.views !== null ? [{ key: "views" as const, value: meeting.views }] : []),
    { key: "rsvps", value: meeting.rsvps },
    { key: "attended", value: meeting.attended },
    { key: "handovers", value: meeting.handovers },
  ];
  const hint = meetingHint(meeting);
  return (
    <section aria-labelledby={titleId} className={CARD}>
      <h2 id={titleId} className={CARD_TITLE}>
        Ostatnie spotkanie · {dayjs(meeting.occurs_on).format("ddd. D MMMM")}
      </h2>
      <ul className={`grid gap-1.5 text-center ${tiles.length === 4 ? "grid-cols-4" : "grid-cols-3"}`}>
        {tiles.map(({ key, value }) => (
          <li key={key} className="rounded-[14px] bg-primary-soft px-1 py-2.5">
            <b className="block font-serif text-[22px] leading-tight font-extrabold text-ink">{formatCount(value)}</b>
            <span className="block text-[11.5px] leading-tight text-ink-soft">
              {formLabel(value, LAST_MEETING_LABELS[key])}
            </span>
          </li>
        ))}
      </ul>
      {hint && <p className="mt-2.5 rounded-[14px] bg-accent-soft px-3 py-2.5 text-[13.5px] leading-snug text-ink">{hint}</p>}
    </section>
  );
}

function Last90DaysCard({ totals }: { totals: GroupStatsLast90Days }) {
  const titleId = useId();
  const tiles: { key: keyof typeof LAST_90_LABELS; value: number }[] = [
    ...(totals.views !== null ? [{ key: "views" as const, value: totals.views }] : []),
    { key: "rsvps", value: totals.rsvps },
    { key: "attended", value: totals.attended },
    { key: "returning_attendees", value: totals.returning_attendees },
    { key: "handovers", value: totals.handovers },
  ];
  return (
    <section aria-labelledby={titleId} className={CARD}>
      <h2 id={titleId} className={CARD_TITLE}>
        Ostatnie 90 dni
      </h2>
      <ul className="grid grid-cols-2 gap-2">
        {tiles.map(({ key, value }, i) => (
          <li
            key={key}
            className={`rounded-[18px] border border-line bg-paper p-3 ${
              i === tiles.length - 1 && tiles.length % 2 === 1 ? "col-span-2" : ""
            }`}
          >
            <b className="block font-serif text-[22px] leading-tight font-extrabold text-ink">{formatCount(value)}</b>
            <span className="block text-[12.5px] text-ink-soft">{formLabel(value, LAST_90_LABELS[key])}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SourcesCard({ sources }: { sources: GroupStatsSource[] }) {
  const titleId = useId();
  const max = Math.max(...sources.map((s) => s.visits));
  return (
    <section aria-labelledby={titleId} className={CARD}>
      <h2 id={titleId} className={CARD_TITLE}>
        Skąd przychodzą goście
      </h2>
      <ul>
        {sources.map(({ source, visits }) => (
          <li key={source} className="my-1.5 grid grid-cols-[110px_1fr_40px] items-center gap-2 text-[13.5px] text-ink">
            <span className="truncate">{sourceLabel(source)}</span>
            <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-[5px] bg-line">
              <span
                className="block h-full bg-primary"
                style={{ width: `${max > 0 ? Math.round((visits / max) * 100) : 0}%` }}
              />
            </span>
            <span className="text-right font-bold tabular-nums">{formatCount(visits)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12.5px] leading-snug text-ink-soft">{SOURCES_FOOTNOTE}</p>
    </section>
  );
}

const TH = "border-b border-line px-0.5 py-1.5 font-semibold text-ink-soft";
const TD = "border-b border-line px-0.5 py-2 tabular-nums";

/** The past meetings; the one in the URL hash (`#term-{id}`, from the
 * attendance page) is scrolled into view and highlighted. */
function PastMeetingsCard({ terms }: { terms: GroupStatsTerm[] }) {
  const titleId = useId();
  const hash = useAppHash();
  const highlightedId = hash.startsWith(TERM_HASH) ? decodeURIComponent(hash.slice(TERM_HASH.length)) : null;
  const highlightedRow = useRef<HTMLTableRowElement>(null);

  useEffect(() => {
    highlightedRow.current?.scrollIntoView({ block: "center" });
  }, [highlightedId]);

  return (
    <section aria-labelledby={titleId} className={CARD}>
      <h2 id={titleId} className={CARD_TITLE}>
        Poprzednie spotkania
      </h2>
      <table className="w-full border-collapse text-[12.5px] text-ink">
        <thead>
          <tr>
            <th scope="col" className={`${TH} text-left`}>
              Data
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Obejrzało
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Zapisy
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Przyszło
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Przekazane
            </th>
          </tr>
        </thead>
        <tbody>
          {terms.map((term) => {
            const highlighted = term.term_id === highlightedId;
            return (
              <tr
                key={term.term_id}
                id={`term-${term.term_id}`}
                ref={highlighted ? highlightedRow : undefined}
                aria-current={highlighted ? "true" : undefined}
                className={highlighted ? "bg-primary-soft" : undefined}
              >
                <td className={TD}>{dayjs(term.occurs_on).format("D MMM")}</td>
                <td className={`${TD} text-right`}>{term.views === null ? "—" : formatCount(term.views)}</td>
                <td className={`${TD} text-right`}>{formatCount(term.rsvps)}</td>
                <td className={`${TD} text-right`}>{formatCount(term.attended)}</td>
                <td className={`${TD} text-right`}>{formatCount(term.handovers)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
