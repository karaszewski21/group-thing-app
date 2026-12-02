import { useState, type ReactNode } from "react";
import type { UseMyTermsResult } from "../../../hooks/useMyTerms";
import { useLoadMoreOnScroll } from "../../../hooks/useLoadMoreOnScroll";
import dayjs from "../../../utils/dayjs";
import { MeetingRowsSkeleton } from "../MeetingsSkeleton";
import { agendaSections, listedTermId, type ListedTerm } from "../meetingsList";

const EMPTY = "rounded-[22px] border border-dashed border-line bg-paper p-5 text-center text-[13px] text-ink-soft";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

interface TermListProps<T extends ListedTerm> {
  entries: T[];
  paged: UseMyTermsResult;
  loading: boolean;
  error: string | null;
  emptyText: string;
  renderTerm: (entry: T) => ReactNode;
}

function Section<T extends ListedTerm>({
  title,
  note,
  entries,
  renderTerm,
}: {
  title: string;
  note?: string;
  entries: T[];
  renderTerm: (entry: T) => ReactNode;
}) {
  if (entries.length === 0) return null;
  return (
    <section aria-label={title} className="mt-5 first:mt-0">
      <h2 className="mb-2 flex items-baseline gap-2 font-serif text-lg font-extrabold text-ink @3xl:text-xl">
        {title}
        {note && <small className="font-sans text-[12.5px] font-bold text-ink-soft">{note}</small>}
      </h2>
      <div className="flex flex-col gap-2.5">
        {entries.map((entry) => (
          <div key={listedTermId(entry)}>{renderTerm(entry)}</div>
        ))}
      </div>
    </section>
  );
}

/** One `/meetings` tab as an agenda: Dziś, Ten tydzień and Później soonest
 * first, then Minione (latest first) behind a toggle — open from the start
 * when nothing is coming up. The server pages come latest date first, so the
 * upcoming part is complete once a past entry or the last page is in; until
 * then, and inside an open Minione, the next page loads as the list end
 * scrolls into view. */
export function TermList<T extends ListedTerm>({
  entries,
  paged,
  loading,
  error,
  emptyText,
  renderTerm,
}: TermListProps<T>) {
  const { hasNextPage, fetchingNextPage, nextPageError, fetchNextPage } = paged;
  const [pastOpen, setPastOpen] = useState<boolean | null>(null);
  const now = dayjs();
  const sections = agendaSections(entries, now);
  const upcomingCount = sections.today.length + sections.week.length + sections.later.length;
  const showPast = pastOpen ?? upcomingCount === 0;
  const upcomingComplete = !hasNextPage || sections.past.length > 0;
  const sentinel = useLoadMoreOnScroll(
    () => void fetchNextPage(),
    !loading && hasNextPage && !fetchingNextPage && nextPageError === null && (!upcomingComplete || showPast),
  );

  return (
    <>
      {error && (
        <p role="alert" className="mb-4 text-center text-[13px] font-semibold text-danger">
          Nie udało się wczytać spotkań — {error}
        </p>
      )}
      {loading ? (
        <MeetingRowsSkeleton />
      ) : entries.length === 0 ? (
        <div className={EMPTY}>{emptyText}</div>
      ) : (
        <div className="flex flex-col">
          <Section title="Dziś" note={now.format("dd D MMMM")} entries={sections.today} renderTerm={renderTerm} />
          <Section title="Ten tydzień" entries={sections.week} renderTerm={renderTerm} />
          <Section title="Później" entries={sections.later} renderTerm={renderTerm} />

          {sections.past.length > 0 && (
            <>
              {upcomingCount > 0 && (
                <button
                  type="button"
                  aria-expanded={showPast}
                  onClick={() => setPastOpen(!showPast)}
                  className={`mt-5 flex min-h-12 w-full items-center justify-between rounded-[18px] border-[1.5px] border-dashed border-line-strong px-4 text-sm font-extrabold text-ink-soft hover:text-ink ${FOCUS}`}
                >
                  Minione ({sections.past.length}
                  {hasNextPage ? "+" : ""})<span aria-hidden="true">{showPast ? "▴" : "▾"}</span>
                </button>
              )}
              {showPast && (
                <Section
                  title={upcomingCount > 0 ? "Minione" : "Ostatnie spotkania"}
                  entries={sections.past}
                  renderTerm={renderTerm}
                />
              )}
            </>
          )}

          {hasNextPage && <div ref={sentinel} aria-hidden="true" className="h-px" />}
          {fetchingNextPage && (
            <p role="status" className="mt-2.5 text-center text-[13px] text-ink-soft">
              Wczytywanie kolejnych spotkań…
            </p>
          )}
          {nextPageError && (
            <div className="mt-2.5 flex flex-col items-center gap-1.5">
              <p role="alert" className="text-center text-xs font-semibold text-danger">
                Nie udało się wczytać kolejnych spotkań
              </p>
              <button
                type="button"
                onClick={() => void fetchNextPage()}
                className={`min-h-11 rounded-full border-[1.5px] border-line bg-paper px-4 text-sm font-bold text-ink hover:border-line-strong ${FOCUS}`}
              >
                Spróbuj ponownie
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
