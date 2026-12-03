import dayjs from "../../utils/dayjs";

type Day = ReturnType<typeof dayjs>;

/** Today, tomorrow and the coming weekend, without repeats. */
function quickDays(now: Day): { label: string; date: string }[] {
  const saturday = now.add((6 - now.day() + 7) % 7, "day");
  const days = [
    { label: "Dziś", day: now },
    { label: "Jutro", day: now.add(1, "day") },
    { label: saturday.format("ddd D MMM"), day: saturday },
    { label: saturday.add(1, "day").format("ddd D MMM"), day: saturday.add(1, "day") },
  ];
  const seen = new Set<string>();
  return days.flatMap(({ label, day }) => {
    const date = day.format("YYYY-MM-DD");
    if (seen.has(date)) return [];
    seen.add(date);
    return [{ label, date }];
  });
}

/** One-tap dates („Dziś”, „Jutro”, the weekend) for a `YYYY-MM-DD` field. */
export function QuickDayChips({ value, onPick }: { value: string; onPick: (date: string) => void }) {
  return (
    <div role="group" aria-label="Szybki wybór dnia" className="flex flex-wrap gap-2">
      {quickDays(dayjs()).map((day) => {
        const on = value === day.date;
        return (
          <button
            key={day.date}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(day.date)}
            className={`min-h-10 rounded-full border-[1.5px] px-3.5 text-[13.5px] font-extrabold first-letter:uppercase focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${
              on ? "border-primary bg-primary text-on-primary" : "border-line bg-paper text-ink hover:border-line-strong"
            }`}
          >
            {day.label}
          </button>
        );
      })}
    </div>
  );
}
