import { useId } from "react";
import type { OrganizationOwnerStats, StatPair } from "../../api/organizations";

const SECTION_LABEL = "mb-2.5 text-[13px] font-extrabold tracking-[.12em] text-ink-soft uppercase";
const CARD = "rounded-[22px] border border-line bg-paper px-4 py-4";
const MUTED = "text-[14px] leading-snug text-ink-soft";
const HEADER_CELL = "px-2 pb-2 text-right text-[12px] font-extrabold tracking-[.04em] text-ink-soft uppercase";
const EMPTY = "Statystyki pojawią się po pierwszym spotkaniu organizacji.";
const FOOTNOTE =
  "Uczestnicy = osoby zapisane na spotkania i wydarzenia tej organizacji, które już się odbyły (każda raz). Powracający = byli na 2+ spotkaniach. Rzeczy = przekazane na spotkaniach i wydarzeniach tej organizacji.";

const ROWS: { label: string; key: keyof Omit<OrganizationOwnerStats, "has_past_meetings"> }[] = [
  { label: "Uczestnicy", key: "attendees" },
  { label: "Powracający", key: "returning" },
  { label: "Rzeczy oddane", key: "items_given" },
  { label: "Rzeczy wymienione", key: "items_swapped" },
];

interface OrganizationStatsPanelProps {
  stats: OrganizationOwnerStats | null;
  loading: boolean;
  error: string | null;
}

function StatRow({ label, pair }: { label: string; pair: StatPair }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="px-2 py-2.5 text-left text-[15px] font-normal text-ink">
        {label}
      </th>
      <td className="px-2 py-2.5 text-right font-serif text-[20px] text-ink">{pair.all_time}</td>
      <td className="px-2 py-2.5 text-right font-serif text-[20px] text-ink">{pair.last_30_days}</td>
    </tr>
  );
}

function StatsCard({ stats, loading, error }: OrganizationStatsPanelProps) {
  if (error) return <p className={MUTED}>Nie udało się wczytać statystyk.</p>;
  if (loading || !stats) return <p className={MUTED}>Wczytywanie statystyk…</p>;
  if (!stats.has_past_meetings) return <p className={`m-0 ${MUTED}`}>{EMPTY}</p>;
  return (
    <>
      <p className={`mb-2 ${MUTED}`}>🔒 Widoczne dla właściciela i administratorów</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <td />
            <th scope="col" className={HEADER_CELL}>
              Od początku
            </th>
            <th scope="col" className={HEADER_CELL}>
              Ostatnie 30 dni
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <StatRow key={row.key} label={row.label} pair={stats[row.key]} />
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[12px] leading-snug text-ink-soft">{FOOTNOTE}</p>
    </>
  );
}

/** An Organization's past-meeting numbers above its page blocks, for an
 * ADMIN viewer (the owner reads theirs on `/organization/stats`). Never
 * visible to other visitors; a failed read only shows a muted line. */
export function OrganizationStatsPanel({ stats, loading, error }: OrganizationStatsPanelProps) {
  const labelId = useId();
  return (
    <div className="mx-auto w-full max-w-[430px] px-4 pt-4 font-sans text-ink lg:max-w-[640px]">
      <section aria-labelledby={labelId}>
        <h2 id={labelId} className={SECTION_LABEL}>
          Statystyki
        </h2>
        <div className={CARD}>
          <StatsCard stats={stats} loading={loading} error={error} />
        </div>
      </section>
    </div>
  );
}
