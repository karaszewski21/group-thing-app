import type { ReactNode } from "react";
import { Link } from "../../routing/navigation";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

interface SectionHeadingProps {
  id?: string;
  children: ReactNode;
  /** "Wszystkie →" on the right; `what` completes the link's name for
   * screen readers ("Wszystkie spotkania →") without lengthening it on screen. */
  link?: { to: string; what: string };
  /** For the primary-colored LINKS page. */
  onPrimary?: boolean;
  /** Content after the title on the right instead of a link, e.g. a count. */
  aside?: ReactNode;
  className?: string;
}

/** The one section title of the profile and Organization pages: 20 px
 * (22 px on a wide screen), extra bold, with an optional "Wszystkie →" link
 * or other content on its right. */
export function SectionHeading({ id, children, link, onPrimary = false, aside, className = "" }: SectionHeadingProps) {
  return (
    <div className={`mb-3 flex items-baseline justify-between gap-3 ${className}`}>
      <h2
        id={id}
        className={`min-w-0 font-serif text-xl leading-tight font-extrabold lg:text-[22px] ${onPrimary ? "text-on-primary" : "text-ink"}`}
      >
        {children}
      </h2>
      {link && (
        <Link
          to={link.to}
          className={`-my-2 flex min-h-[44px] shrink-0 items-center text-[13px] font-extrabold whitespace-nowrap ${
            onPrimary ? "text-on-primary" : "text-primary-fg"
          } ${FOCUS_RING}`}
        >
          <span>
            Wszystkie <span className="sr-only">{link.what}</span> →
          </span>
        </Link>
      )}
      {aside}
    </div>
  );
}
