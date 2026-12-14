import { Link } from "../../routing/navigation";
import { PRIVACY_PATH } from "../../routing/paths";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** A discreet row at the end of the page content, above the bottom tab bar. */
export function SiteFooter() {
  return (
    <footer className="mt-auto flex-none px-4 pt-3 pb-1 text-center text-[13px] text-ink-soft">
      <Link
        to={PRIVACY_PATH}
        className={`inline-flex min-h-11 items-center rounded px-3 hover:underline ${FOCUS_RING}`}
      >
        Prywatność
      </Link>
    </footer>
  );
}
