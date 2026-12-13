import { pluralPl } from "../../utils/plural";

/** The orange count after a nav label (the number of NEW chat reports), with
 * the Polish noun for screen readers. Renders nothing for zero. */
export function NavCounter({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <>
      {" "}
      <span
        data-counter=""
        className="inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-orange px-1.5 text-[12px] font-extrabold text-ink"
      >
        {count}
        {" "}
        <span className="sr-only">{pluralPl(count, "nowe zgłoszenie", "nowe zgłoszenia", "nowych zgłoszeń")}</span>
      </span>
    </>
  );
}
