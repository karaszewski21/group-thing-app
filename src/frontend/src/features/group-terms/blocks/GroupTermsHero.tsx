"use client";

import type { GroupTerm, OrganizationGroup } from "../../../api/organizations";
import { Link } from "../../../routing/navigation";
import { organizationGroupsPath } from "../../../routing/paths";
import dayjs from "../../../utils/dayjs";
import { pluralPl } from "../../../utils/plural";
import { organizerTermPath } from "../../organization-public/organizerHelpers";
import { SceneAvatar } from "../../scenes/SceneAvatar";
import { useGroupTermsPage } from "../GroupTermsContext";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

function groupFacts(group: OrganizationGroup): string {
  const next = group.next_term;
  if (!next) return "brak zaplanowanych terminów";
  const terms = group.upcoming_term_count;
  return `${terms} ${pluralPl(terms, "termin", "terminy", "terminów")} · zapisanych: ${next.attendee_count}`;
}

/** The group's next term as the page's strong card: the date, the hour,
 * the place and the call to sign up, linking to the term page. */
function NextTermCard({ slug, group, term }: { slug: string; group: OrganizationGroup; term: GroupTerm | null }) {
  const next = group.next_term;
  if (!next) return null;
  const date = dayjs(next.occurs_on);
  return (
    <Link
      to={term?.path ?? organizerTermPath(slug, group.id, next.id)}
      aria-label={`Zobacz najbliższy termin grupy ${group.name}`}
      className={`flex flex-col gap-3 rounded-3xl bg-primary p-4 text-on-primary no-underline ${FOCUS_RING}`}
    >
      <span className="text-[12px] font-extrabold tracking-wide uppercase">Najbliższy termin</span>
      <span className="flex items-center gap-3">
        <span className="flex h-[62px] w-14 flex-none flex-col items-center justify-center rounded-2xl bg-paper text-primary-fg">
          <span className="text-[11px] font-extrabold uppercase">{date.format("ddd")}</span>
          <span className="font-serif text-2xl leading-none font-extrabold">{date.format("D")}</span>
          <span className="text-[11px] font-extrabold uppercase">{date.format("MMM")}</span>
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-serif text-xl font-extrabold">{date.format("dddd, [godz.] HH:mm")}</span>
          {term?.location_name && <span className="text-[13px]">{term.location_name}</span>}
        </span>
      </span>
      <span className="flex min-h-12 items-center justify-center rounded-full bg-paper text-[15px] font-extrabold text-primary-fg">
        Zobacz i zapisz się →
      </span>
    </Link>
  );
}

/** The way back to the group list, the group's 4:5 scene beside its name
 * (the page's `h1`), the description and the next term's card. */
export function GroupTermsHero() {
  const { owner, group, description, terms } = useGroupTermsPage();
  const slug = owner.slug ?? owner.party_id;
  const nextTerm = terms.find((term) => term.id === group.next_term?.id) ?? null;
  return (
    <div className="flex flex-col gap-4 px-4 pt-1">
      <Link
        to={organizationGroupsPath(slug)}
        className={`flex min-h-11 items-center self-start text-[14px] font-extrabold text-primary-fg no-underline ${FOCUS_RING}`}
      >
        ← Wszystkie grupy
      </Link>
      <div className="flex items-end gap-3.5">
        <SceneAvatar
          avatar={group.scene_avatar}
          fallbackInitial={group.name.slice(0, 1).toUpperCase()}
          className="aspect-[4/5] w-[132px] flex-none rounded-[22px] shadow-[0_10px_24px_-16px_var(--color-scrim)]"
          initialClassName="text-[48px]"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 pb-1">
          <span className="self-start rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-extrabold text-accent-fg">
            Grupa
          </span>
          <h1 className="font-serif text-[26px] leading-tight font-extrabold text-ink">{group.name}</h1>
          <span className="text-[13px] text-ink-soft">{groupFacts(group)}</span>
        </div>
      </div>
      {description && (
        <p className="text-[15px] leading-normal whitespace-pre-line text-ink-soft">{description}</p>
      )}
      <NextTermCard slug={slug} group={group} term={nextTerm} />
    </div>
  );
}
