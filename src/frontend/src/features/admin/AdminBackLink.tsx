import { Link } from "../../routing/navigation";

/** The „← Rzeczy” link above an admin sub-page title, back to its list. */
export function AdminBackLink({ to, label }: { to: string; label: string }) {
  return (
    <nav aria-label="Ścieżka" className="mb-1">
      <Link
        to={to}
        className="inline-flex min-h-8 items-center gap-1 rounded-full text-[13.5px] font-extrabold text-primary-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        <span aria-hidden="true">←</span> {label}
      </Link>
    </nav>
  );
}
