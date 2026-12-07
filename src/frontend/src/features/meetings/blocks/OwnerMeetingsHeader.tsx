"use client";

import { OwnerPageHeader } from "../../../components/shared/OwnerPageHeader";
import { pluralPl } from "../../../utils/plural";
import { useOwnerMeetingsPage } from "../OwnerMeetingsContext";

/** The owner's banner strip, the page heading and the meeting count. */
export function OwnerMeetingsHeader() {
  const { owner, meetings } = useOwnerMeetingsPage();
  return (
    <header>
      <title>{`Spotkania · ${owner.display_name}`}</title>
      <OwnerPageHeader owner={owner} />
      <div className="flex items-baseline justify-between gap-3 px-4 pt-5">
        <h1 className="font-serif text-[26px] leading-tight font-extrabold text-ink">
          Spotkania<span className="sr-only">: {owner.display_name}</span>
        </h1>
        {meetings.length > 0 && (
          <span className="text-[13px] text-ink-soft">
            {meetings.length}{" "}
            {pluralPl(meetings.length, "zaplanowane spotkanie", "zaplanowane spotkania", "zaplanowanych spotkań")}
          </span>
        )}
      </div>
    </header>
  );
}
