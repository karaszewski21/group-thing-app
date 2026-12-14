import { useId } from "react";
import { formatCount } from "../metrics";

const HEIGHT = 140;
const BASELINE = 130;
const BAR = 9;
const BAR_GAP = 1;
const GROUP_GAP = 7;

/** Grouped columns, one group per day with one bar per series (e.g. listed,
 * reserved, handed over). The legend and the SVG are decorative; every value
 * is in a screen-reader table. `className` is the bar's `fill-*` token,
 * `swatchClassName` the legend's matching `bg-*` token. */
export function ColumnChart({
  caption,
  series,
  columns,
}: {
  caption: string;
  series: { label: string; className: string; swatchClassName: string }[];
  columns: { label: string; values: number[] }[];
}) {
  const captionId = useId();
  const groupWidth = series.length * (BAR + BAR_GAP) + GROUP_GAP;
  const width = Math.max(columns.length * groupWidth + GROUP_GAP, 1);
  const max = Math.max(1, ...columns.flatMap((column) => column.values));

  return (
    <figure aria-labelledby={captionId} className="m-0">
      <figcaption id={captionId} className="mb-2 text-[13px] text-ink-soft">{caption}</figcaption>
      <div aria-hidden="true" className="mb-1.5 flex flex-wrap gap-3.5 text-[12px] text-ink-soft">
        {series.map((entry) => (
          <span key={entry.label} className="inline-flex items-center gap-1.5">
            <span className={`size-2.5 flex-none rounded-[2px] ${entry.swatchClassName}`} />
            {entry.label}
          </span>
        ))}
      </div>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${width} ${HEIGHT}`}
        preserveAspectRatio="xMinYMax meet"
        className="block h-[140px] w-full max-w-[560px]"
      >
        <line x1="0" y1={BASELINE} x2={width} y2={BASELINE} className="stroke-line" />
        {columns.map((column, c) =>
          column.values.map((value, s) => {
            const height = (value / max) * (BASELINE - 10);
            return (
              <rect
                key={`${column.label}-${s}`}
                x={GROUP_GAP + c * groupWidth + s * (BAR + BAR_GAP)}
                y={BASELINE - height}
                width={BAR}
                height={height}
                rx="2"
                className={series[s]?.className}
              />
            );
          }),
        )}
      </svg>
      <div className="sr-only">
        <table>
          <thead>
            <tr>
              <th scope="col">Dzień</th>
              {series.map((entry) => (
                <th key={entry.label} scope="col">
                  {entry.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.map((column) => (
              <tr key={column.label}>
                <th scope="row">{column.label}</th>
                {column.values.map((value, s) => (
                  <td key={series[s]?.label ?? s}>{formatCount(value)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
