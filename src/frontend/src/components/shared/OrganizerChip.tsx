import { Link } from "../../routing/navigation";

/** The small chip to the organizer's page laid over a showcase (the term's
 * scene, the event's banner) in its top-right corner; nothing without
 * `organizerSlug`. */
export function OrganizerChip({
  organizerName,
  organizerSlug,
}: {
  organizerName: string | null;
  /** The organizer page's path segment: an Organization slug or, for an
   * organizer without one, their party id (the person profile). */
  organizerSlug: string | null;
}) {
  if (!organizerSlug) return null;
  return (
    <Link
      to={`/${organizerSlug}`}
      className="absolute top-3 right-3 z-10 inline-flex min-h-9 max-w-[60%] items-center gap-1.5 rounded-full bg-paper/90 py-1 pr-3 pl-1 text-xs font-bold text-ink shadow-[0_4px_14px_-6px_rgba(19,38,29,.45)] backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
    >
      <span
        aria-hidden="true"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary font-serif text-[11px] font-extrabold text-on-primary"
      >
        {(organizerName ?? "?").slice(0, 1).toUpperCase()}
      </span>
      <span className="truncate">{organizerName ?? "Strona organizatora"}</span>
    </Link>
  );
}
