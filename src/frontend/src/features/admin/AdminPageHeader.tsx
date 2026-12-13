import type { ReactNode } from "react";

/** The top of an admin page: the title, a line under it and an optional
 * main action on the right (below the title on a phone). */
export function AdminPageHeader({
  title,
  subtitle,
  action,
  before,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  /** Above the title, e.g. a breadcrumb back to the list. */
  before?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {before}
        {/* The phone top bar already shows the section name. */}
        <h1 className="font-serif text-[30px] leading-tight font-extrabold text-ink max-md:sr-only">{title}</h1>
        {subtitle && <p className="text-[14.5px] text-ink-soft md:mt-1">{subtitle}</p>}
      </div>
      {action && <div className="flex-none">{action}</div>}
    </div>
  );
}
