"use client";

import type { OrganizationGroupCard } from "../../../api/organizations";
import { Link } from "../../../routing/navigation";
import { groupTermsPath } from "../../../routing/paths";
import dayjs from "../../../utils/dayjs";
import { pluralPl } from "../../../utils/plural";
import { SceneAvatar } from "../../scenes/SceneAvatar";
import { useOrganizationGroupsPage } from "../OrganizationGroupsContext";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** One group as a card: its 4:5 scene, name, description, next term and
 * term count, linking to the group's page. */
function GroupListCard({ slug, group }: { slug: string; group: OrganizationGroupCard }) {
  const next = group.next_term;
  const terms = group.upcoming_term_count;
  return (
    <Link
      to={groupTermsPath(slug, group.id)}
      className={`flex gap-3 rounded-[22px] border border-line bg-paper p-2.5 text-ink no-underline ${FOCUS_RING}`}
    >
      <SceneAvatar
        avatar={group.scene_avatar}
        fallbackInitial={group.name.slice(0, 1).toUpperCase()}
        className="aspect-[4/5] w-[92px] flex-none rounded-2xl"
        initialClassName="text-[36px]"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
        <h2 className="font-serif text-lg leading-tight font-extrabold">{group.name}</h2>
        {group.description && (
          <span className="line-clamp-2 text-[13px] leading-snug text-ink-soft">{group.description}</span>
        )}
        <span className="flex-1" />
        {next ? (
          <>
            <span className="text-[13px] font-extrabold">
              Najbliższy: {dayjs(next.occurs_on).format("dd D MMM, HH:mm")}
            </span>
            <span className="text-[12.5px] font-extrabold text-primary-fg">
              {terms} {pluralPl(terms, "termin", "terminy", "terminów")} →
            </span>
          </>
        ) : (
          <span className="text-[13px] text-ink-soft">Brak zaplanowanych terminów</span>
        )}
      </div>
      <span aria-hidden="true" className="self-center text-xl text-ink-soft">
        ›
      </span>
    </Link>
  );
}

/** Every public group of the Organization, newest first, or the empty notice. */
export function OrganizationGroupsList() {
  const { owner, groups } = useOrganizationGroupsPage();
  const slug = owner.slug ?? owner.party_id;
  if (groups.length === 0) {
    return (
      <div className="px-4 pt-4">
        <div className="rounded-3xl border border-line bg-paper p-4">
          <p className="text-[14px] font-bold text-ink">{owner.display_name} nie ma teraz publicznych grup</p>
        </div>
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-2.5 px-4 pt-3">
      {groups.map((group) => (
        <li key={group.id}>
          <GroupListCard slug={slug} group={group} />
        </li>
      ))}
    </ul>
  );
}
