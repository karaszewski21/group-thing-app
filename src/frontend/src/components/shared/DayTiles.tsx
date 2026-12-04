import { useState } from "react";
import dayjs from "../../utils/dayjs";

const TILE_DAYS = 5;
const TILE =
  "flex min-h-15 min-w-16.5 flex-none flex-col items-center justify-center rounded-2xl px-3 py-1.5 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const TILE_ON = "border-2 border-primary bg-primary text-on-primary";
const TILE_OFF = "border-[1.5px] border-line bg-paper text-ink hover:border-line-strong";

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The next five days from today („Dziś”, „Jutro”, then the weekday). */
function nextDays(): { date: string; top: string; main: string; name: string }[] {
  const today = dayjs();
  return Array.from({ length: TILE_DAYS }, (_, i) => {
    const day = today.add(i, "day");
    const top = i === 0 ? "Dziś" : i === 1 ? "Jutro" : capitalize(day.format("ddd").replace(".", ""));
    return { date: day.format("YYYY-MM-DD"), top, main: day.format("D MMM"), name: `${top}, ${day.format("D MMMM")}` };
  });
}

/** „Kiedy?”: one tap for each of the next five days, „Inna data” for any
 * other, which shows the date field („Data”). `value` is `YYYY-MM-DD` or `""`;
 * a value outside the tiles (an edited past date) shows the field at once. */
export function DayTiles({
  value,
  onChange,
  min,
  idPrefix,
  invalid = false,
  describedBy,
  onBlur,
}: {
  value: string;
  onChange: (date: string) => void;
  min?: string;
  idPrefix: string;
  invalid?: boolean;
  describedBy?: string;
  onBlur?: () => void;
}) {
  const days = nextDays();
  const onTile = days.some((d) => d.date === value);
  const [pickingOther, setPickingOther] = useState(false);
  const other = pickingOther || (value !== "" && !onTile);

  return (
    <div className="flex flex-col gap-2.5">
      <div role="group" aria-label="Dzień" className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-0.5 pb-1 [scrollbar-width:none] md:-mx-5 md:px-5">
        {days.map((d) => {
          const on = !other && value === d.date;
          return (
            <button
              key={d.date}
              type="button"
              aria-pressed={on}
              aria-label={d.name}
              onClick={() => {
                setPickingOther(false);
                onChange(d.date);
              }}
              className={`${TILE} ${on ? TILE_ON : TILE_OFF}`}
            >
              <span aria-hidden="true" className="text-xs font-bold opacity-80">
                {d.top}
              </span>
              <span aria-hidden="true" className="text-base font-extrabold">
                {d.main}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={other}
          aria-controls={other ? `${idPrefix}-date` : undefined}
          onClick={() => setPickingOther(true)}
          className={`${TILE} ${other ? TILE_ON : TILE_OFF}`}
        >
          <span className="text-xs font-bold opacity-80">Inna</span>
          <span className="text-base font-extrabold">data</span>
        </button>
      </div>
      {other && (
        <label className="flex min-h-13 items-center justify-between gap-3 rounded-2xl border-[1.5px] border-line bg-cream pr-1.5 pl-3.5">
          <span className="text-[15px] font-extrabold text-ink">Data</span>
          <input
            id={`${idPrefix}-date`}
            type="date"
            min={min}
            value={value}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onBlur}
            className="min-h-11 min-w-0 border-0 bg-transparent text-right text-lg font-extrabold text-ink"
          />
        </label>
      )}
    </div>
  );
}

/** A big time field („Godzina”, „Od”, „Do”) with its label inside the box. */
export function TimeBox({
  id,
  label,
  value,
  onChange,
  invalid = false,
  describedBy,
  onBlur,
  ariaLabel,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (time: string) => void;
  invalid?: boolean;
  describedBy?: string;
  onBlur?: () => void;
  /** A longer accessible name than the visible label. */
  ariaLabel?: string;
}) {
  return (
    <label
      htmlFor={id}
      className={`flex min-h-15 flex-col justify-center rounded-2xl border-[1.5px] bg-cream px-3.5 py-1 ${invalid ? "border-danger" : "border-line"}`}
    >
      <span className="text-[12.5px] font-extrabold text-ink-soft">{label}</span>
      <input
        id={id}
        type="time"
        value={value}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        className="min-w-0 border-0 bg-transparent p-0 text-lg font-extrabold text-ink"
      />
    </label>
  );
}
