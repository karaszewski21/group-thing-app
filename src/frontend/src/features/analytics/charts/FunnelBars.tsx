import { useId } from "react";
import { formatCount, sharePercent, stepChangeArrow, stepChangeText, stepDrops, weakestStep } from "../metrics";

const WEAKEST_NOTE = "Najwięcej osób odpada tutaj";

/** Horizontal funnel bars, each step as wide as its share of the first one.
 * `withShares` adds „{n} · {pct}%”, the change into each step („↓ −52%”, or
 * „↑ +12%” when a step outnumbers the one before) and marks the largest drop. The bars are decorative; the same numbers are in a
 * screen-reader table. */
export function FunnelBars({
  caption,
  steps,
  withShares = false,
}: {
  caption: string;
  steps: { label: string; value: number }[];
  withShares?: boolean;
}) {
  const captionId = useId();
  const base = steps[0]?.value ?? 0;
  const drops = stepDrops(steps.map((step) => step.value));
  const weakest = withShares ? weakestStep(drops) : null;
  const dropText = (i: number) => {
    const drop = drops[i];
    if (drop === null) return "";
    return i === weakest ? `${stepChangeText(drop)} · ${WEAKEST_NOTE}` : stepChangeText(drop);
  };

  return (
    <figure aria-labelledby={captionId} className="m-0">
      <figcaption id={captionId} className={withShares ? "mb-3.5 text-[13px] text-ink-soft" : "mb-1 text-[13px] font-extrabold text-ink-soft"}>
        {caption}
      </figcaption>
      <div aria-hidden="true" className="flex flex-col gap-1">
        {steps.map((step, i) => {
          const weak = i === weakest;
          const width = base > 0 ? (step.value / base) * 100 : 0;
          return (
            <div key={step.label}>
              {withShares && i > 0 && drops[i] !== null && (
                <p
                  className={`m-0 text-[12px] sm:pl-[12.5rem] ${weak ? "font-extrabold text-danger" : "text-ink-soft"}`}
                >
                  {stepChangeArrow(drops[i] ?? 0)} {dropText(i)}
                </p>
              )}
              <div className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2.5 text-[13px] sm:grid-cols-[12rem_1fr_6rem]">
                <span className="text-ink">{step.label}</span>
                <svg viewBox="0 0 100 22" preserveAspectRatio="none" className="block h-[22px] w-full" aria-hidden="true">
                  <rect width="100" height="22" rx="6" className="fill-stage" />
                  <rect width={width} height="22" rx="6" className={weak ? "fill-orange" : "fill-primary"} />
                </svg>
                <span className="text-right text-ink-soft tabular-nums">
                  {withShares ? `${formatCount(step.value)} · ${sharePercent(step.value, base)}` : formatCount(step.value)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="sr-only">
        <table>
          <thead>
            <tr>
              <th scope="col">Krok</th>
              <th scope="col">Liczba</th>
              {withShares && <th scope="col">Udział</th>}
              {withShares && <th scope="col">Zmiana</th>}
            </tr>
          </thead>
          <tbody>
            {steps.map((step, i) => (
              <tr key={step.label}>
                <th scope="row">{step.label}</th>
                <td>{formatCount(step.value)}</td>
                {withShares && <td>{sharePercent(step.value, base)}</td>}
                {withShares && <td>{dropText(i)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
