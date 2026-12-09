import type { ReactNode } from "react";
import { Link } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import { FOCUS_RING } from "./accountPageStyles";

const BACK_CLASS = `self-start rounded-md text-sm font-extrabold text-primary-fg ${FOCUS_RING}`;

/** The way back of a sub-page: a link, or a button where leaving needs more
 * than a navigation (the place form opened from another form). */
export type SubPageBack = { label: string; to: string } | { label: string; onClick: () => void };

/** The top of a Konto sub-page: the way back („‹ Konto” unless `back` says
 * otherwise), the title with an optional action beside it (such as
 * „+ Dodaj”), and one line on what the page is for. */
export function AccountSubPageHeader({
  title,
  intro,
  action,
  back = { label: "‹ Konto", to: viewPath("account") },
  titleId,
}: {
  title: string;
  intro: string;
  action?: ReactNode;
  back?: SubPageBack;
  titleId?: string;
}) {
  return (
    <div className="mb-3.5 flex flex-col gap-1">
      {"to" in back ? (
        <Link to={back.to} className={BACK_CLASS}>
          {back.label}
        </Link>
      ) : (
        <button type="button" onClick={back.onClick} className={BACK_CLASS}>
          {back.label}
        </button>
      )}
      <div className="flex items-center justify-between gap-2.5">
        <h1 id={titleId} className="font-serif text-[28px] leading-tight font-extrabold tracking-tight text-ink">
          {title}
        </h1>
        {action}
      </div>
      <p className="text-[15px] leading-snug text-ink-soft">{intro}</p>
    </div>
  );
}

/** The small „+ Dodaj” pill beside a sub-page's title. */
export function AccountAddLink({ to, label = "+ Dodaj", ref }: { to: string; label?: string; ref?: (el: HTMLAnchorElement | null) => void }) {
  return (
    <Link
      ref={ref}
      to={to}
      className={`flex min-h-10 flex-none items-center rounded-full bg-primary px-3.5 text-sm font-extrabold text-on-primary hover:brightness-95 ${FOCUS_RING}`}
    >
      {label}
    </Link>
  );
}

/** A sub-page's empty state: an icon tile, a title, one line and the way on. */
export function AccountEmptyState({
  icon,
  tone,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  tone: "primary" | "accent";
  title: string;
  text: string;
  children?: ReactNode;
}) {
  const tile = tone === "primary" ? "bg-primary-soft text-primary-fg" : "bg-accent-soft text-accent-fg";
  return (
    <section className="flex flex-col items-center gap-3 rounded-[22px] border border-line bg-paper px-5 py-7 text-center">
      <span aria-hidden="true" className={`flex h-16 w-16 items-center justify-center rounded-[20px] ${tile}`}>
        {icon}
      </span>
      <h2 className="font-serif text-[21px] font-extrabold text-ink">{title}</h2>
      <p className="max-w-72 text-[14.5px] leading-snug text-ink-soft">{text}</p>
      {children}
    </section>
  );
}
