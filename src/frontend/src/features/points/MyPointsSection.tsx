import { useMyPoints, useMyPointsHistory } from "../../hooks/useMyPoints";
import { PointsHistoryRow } from "./PointsHistoryRow";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const MORE_BUTTON = `flex min-h-11 w-full items-center justify-center rounded-full border-[1.5px] border-line bg-paper px-4 text-[14px] font-extrabold text-ink disabled:opacity-60 ${FOCUS_RING}`;
const ALERT = "rounded-2xl bg-danger-soft px-3 py-2.5 text-sm text-danger";
const TILE = "flex min-h-20 flex-col items-center justify-center gap-0.5 rounded-[18px] @3xl:min-h-24";
const VALUE = "font-serif text-[26px] leading-[1.1] font-extrabold text-ink @3xl:text-[32px]";

function Tile({ value, label, className, labelClassName }: { value: number | undefined; label: string; className: string; labelClassName: string }) {
  return (
    <div className={`${TILE} ${className}`}>
      <b className={VALUE}>{value ?? "–"}</b>{" "}
      <span className={`text-[13px] font-extrabold ${labelClassName}`}>{label}</span>
    </div>
  );
}

function History() {
  const history = useMyPointsHistory();
  if (history.loading) return <p className="m-0 text-[13px] text-ink-soft">Ładowanie historii…</p>;
  if (history.error) {
    return (
      <p role="alert" className={`m-0 ${ALERT}`}>
        {history.error}
      </p>
    );
  }
  if (history.entries.length === 0) {
    return <p className="m-0 text-[13px] text-ink-soft">Nie masz jeszcze żadnych punktów.</p>;
  }
  return (
    <>
      <ul aria-labelledby="points-history" className="m-0 flex list-none flex-col gap-2 p-0">
        {history.entries.map((entry) => (
          <PointsHistoryRow key={entry.id} entry={entry} />
        ))}
      </ul>
      {history.nextPageError ? (
        <p role="alert" className={`m-0 ${ALERT}`}>
          Nie udało się wczytać starszych wpisów.{" "}
          <button type="button" onClick={() => void history.fetchNextPage()} className={`font-bold underline ${FOCUS_RING}`}>
            Spróbuj ponownie
          </button>
        </p>
      ) : (
        history.hasNextPage && (
          <button
            type="button"
            onClick={() => void history.fetchNextPage()}
            disabled={history.fetchingNextPage}
            className={MORE_BUTTON}
          >
            {history.fetchingNextPage ? "Wczytywanie…" : "Pokaż starsze"}
          </button>
        )
      )}
    </>
  );
}

/** „Twoje punkty” at the top of /about/points for a logged-in visitor: the
 * available, held and reputation points and their history. Nobody else sees
 * these numbers. Rendered only with a session, so its queries never run for
 * a guest. */
export function MyPointsSection() {
  const { data: summary, error } = useMyPoints();
  return (
    <section
      aria-labelledby="points-heading"
      className="flex flex-col gap-3 rounded-[24px] border border-line bg-paper p-5 @3xl:p-7"
    >
      <div className="flex items-baseline justify-between gap-2.5">
        <h2 id="points-heading" className="m-0 font-serif text-[22px] leading-[1.2] font-extrabold text-ink @3xl:text-[28px]">
          Twoje punkty
        </h2>
        <span className="text-[13px] text-ink-soft">Widzisz to tylko Ty.</span>
      </div>
      {error ? (
        <p role="alert" className={`m-0 ${ALERT}`}>
          {error}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2 @3xl:gap-4">
          <Tile value={summary?.balance} label="dostępne" className="bg-[#fff1e6]" labelClassName="text-[#8a3704]" />
          <Tile value={summary?.held} label="zablokowane" className="bg-cream" labelClassName="text-ink-soft" />
          <Tile value={summary?.reputation} label="reputacja" className="bg-primary-soft" labelClassName="text-[#0b5a47]" />
        </div>
      )}
      <p className="m-0 text-[13px] leading-[1.4] text-ink-soft">
        Zablokowane to punkty na rzeczy, które rezerwujesz. Po odbiorze trafią do właściciela, a po anulowaniu wrócą do
        Ciebie.
      </p>
      <h3 id="points-history" className="mt-1 mb-0 text-base font-extrabold text-ink">
        Historia
      </h3>
      <History />
    </section>
  );
}
