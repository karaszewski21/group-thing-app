"use client";

import { useId } from "react";
import type { GroupTerm } from "../../../api/organizations";
import { SectionHeading } from "../../../components/shared/SectionHeading";
import { Link } from "../../../routing/navigation";
import dayjs from "../../../utils/dayjs";
import { pluralPl } from "../../../utils/plural";
import { DateTile } from "../../organization-public/blocks/DateTile";
import { useGroupTermsPage } from "../GroupTermsContext";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** One later term as a row: the date tile, the day and hour, the
 * description, the place and the sign-up count, linking to the term page. */
function TermRow({ term }: { term: GroupTerm }) {
  const attendees = `${term.attendee_count} ${pluralPl(term.attendee_count, "zapisany", "zapisanych", "zapisanych")}`;
  return (
    <Link to={term.path} className={`flex items-center gap-3 p-3 text-ink no-underline ${FOCUS_RING}`}>
      <DateTile occursOn={term.occurs_on} className="bg-primary-soft text-primary-fg" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[14.5px] font-extrabold first-letter:uppercase">
          {dayjs(term.occurs_on).format("dddd, D MMMM · HH:mm")}
        </span>
        {term.description && <span className="truncate text-[13px]">{term.description}</span>}
        <span className="text-[12.5px] text-ink-soft">
          {term.location_name ? `${term.location_name} · ${attendees}` : attendees}
        </span>
      </span>
      <span aria-hidden="true" className="text-ink-soft">
        ›
      </span>
    </Link>
  );
}

/** The group's terms after the next one, earliest first; the empty notice
 * when nothing is planned; nothing when the next term is the only one. */
export function GroupTermsList() {
  const headingId = useId();
  const { group, terms } = useGroupTermsPage();

  if (terms.length === 0) {
    return (
      <div className="px-4 pt-5">
        <div className="rounded-3xl border border-line bg-paper p-4">
          <p className="text-[14px] font-bold text-ink">{group.name} nie ma teraz zaplanowanych terminów</p>
        </div>
      </div>
    );
  }
  const later = terms.filter((term) => term.id !== group.next_term?.id);
  if (later.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="px-4 pt-6">
      <SectionHeading id={headingId}>Kolejne terminy</SectionHeading>
      <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-paper">
        {later.map((term) => (
          <li key={term.id}>
            <TermRow term={term} />
          </li>
        ))}
      </ul>
    </section>
  );
}
