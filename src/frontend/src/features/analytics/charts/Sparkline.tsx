import { useId } from "react";
import { formatCount, type DeltaTone } from "../metrics";

const WIDTH = 150;
const HEIGHT = 30;
const PAD = 2;

const STROKE: Record<DeltaTone, string> = {
  better: "stroke-primary-fg",
  worse: "stroke-danger",
  neutral: "stroke-ink-soft",
};

/** A small daily trend line coloured like its tile's change. The SVG is
 * decorative; the caption and the days stay readable in a screen-reader table.
 * A day without a value (`null`) is left out of the line. */
export function Sparkline({
  caption,
  points,
  tone,
  formatValue = formatCount,
}: {
  caption: string;
  points: { label: string; value: number | null }[];
  tone: DeltaTone;
  formatValue?: (value: number) => string;
}) {
  const captionId = useId();
  const values = points.flatMap((point) => (point.value === null ? [] : [point.value]));
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const step = points.length > 1 ? WIDTH / (points.length - 1) : 0;
  const line = points
    .flatMap((point, i) =>
      point.value === null
        ? []
        : [`${(i * step).toFixed(1)},${(HEIGHT - PAD - ((point.value - min) / range) * (HEIGHT - 2 * PAD)).toFixed(1)}`],
    )
    .join(" ");

  return (
    <figure aria-labelledby={captionId} className="m-0 mt-2">
      <figcaption id={captionId} className="sr-only">{caption}</figcaption>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="block h-[30px] w-full overflow-visible"
      >
        {values.length > 0 && (
          <polyline fill="none" strokeWidth={1.6} vectorEffect="non-scaling-stroke" className={STROKE[tone]} points={line} />
        )}
      </svg>
      <div className="sr-only">
        <table>
          <thead>
            <tr>
              <th scope="col">Dzień</th>
              <th scope="col">Wartość</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.label}>
                <th scope="row">{point.label}</th>
                <td>{point.value === null ? "—" : formatValue(point.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
