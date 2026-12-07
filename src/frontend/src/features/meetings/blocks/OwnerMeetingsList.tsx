"use client";

import { useState } from "react";
import type { OwnerMeeting } from "../../../api/ownerItems";
import dayjs from "../../../utils/dayjs";
import { pluralPl } from "../../../utils/plural";
import { EventTile } from "../../search/EventSearchTile";
import { TermTile } from "../../search/TermSearchTile";
import { useOwnerMeetingsPage } from "../OwnerMeetingsContext";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** One meeting as the search grid's tile: a term with its scene, an event
 * with its banner, each with the date chip; a term adds its sign-ups. */
function MeetingTile({ meeting }: { meeting: OwnerMeeting }) {
  if (meeting.kind === "EVENT") {
    return (
      <EventTile
        href={meeting.path}
        title={meeting.name}
        subtitle={null}
        startsAt={meeting.starts_at}
        place={meeting.location_name}
        bannerThumbUrl={meeting.banner_thumb_url}
      />
    );
  }
  const attendees = `${meeting.attendee_count} ${pluralPl(meeting.attendee_count, "zapisany", "zapisanych", "zapisanych")}`;
  return (
    <TermTile
      href={meeting.path}
      title={meeting.name}
      subtitle={null}
      startsAt={meeting.starts_at}
      place={meeting.location_name}
      attendancePoints={meeting.attendance_points}
      sceneAvatar={meeting.scene_avatar}
      pill={
        <span className="mt-1 self-start rounded-full border border-white/40 bg-white/20 px-2 py-0.5 text-[11px] font-bold">
          {attendees}
        </span>
      }
    />
  );
}

/** The meetings grouped by month, each month under its own heading. */
function monthsOf(meetings: OwnerMeeting[]): { key: string; label: string; meetings: OwnerMeeting[] }[] {
  const months: { key: string; label: string; meetings: OwnerMeeting[] }[] = [];
  for (const meeting of meetings) {
    const date = dayjs(meeting.starts_at);
    const key = date.format("YYYY-MM");
    const last = months.at(-1);
    if (last?.key === key) last.meetings.push(meeting);
    else months.push({ key, label: date.format("MMMM YYYY"), meetings: [meeting] });
  }
  return months;
}

/** The owner's upcoming terms and events, earliest first, under month
 * headings, with a filter by name when there are several; or the empty
 * notice. */
export function OwnerMeetingsList() {
  const { owner, meetings } = useOwnerMeetingsPage();
  const [name, setName] = useState<string | null>(null);
  if (meetings.length === 0) {
    return (
      <div className="px-4 pt-4">
        <div className="rounded-3xl border border-line bg-paper p-4">
          <p className="text-[14px] font-bold text-ink">{owner.display_name} nie ma teraz zaplanowanych spotkań</p>
        </div>
      </div>
    );
  }
  const names = [...new Set(meetings.map((meeting) => meeting.name))];
  const shown = name === null ? meetings : meetings.filter((meeting) => meeting.name === name);
  const filters: [string | null, string][] = [[null, "Wszystkie"], ...names.map((n): [string, string] => [n, n])];
  return (
    <div className="flex flex-col gap-3.5 px-4 pt-3">
      {names.length > 1 && (
        <div role="group" aria-label="Pokaż spotkania" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {filters.map(([value, label]) => {
            const on = value === name;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => setName(value)}
                className={`min-h-10 flex-none rounded-full px-4 text-[14px] font-extrabold whitespace-nowrap ${
                  on ? "bg-ink text-paper" : "border-[1.5px] border-line bg-paper text-ink"
                } ${FOCUS_RING}`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      {monthsOf(shown).map((month) => (
        <section key={month.key} aria-label={month.label} className="flex flex-col gap-2.5">
          <h2 className="mt-1 text-[13px] font-extrabold tracking-wide text-ink-soft uppercase">{month.label}</h2>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {month.meetings.map((meeting) => (
              <li key={`${meeting.kind}-${meeting.id}`}>
                <MeetingTile meeting={meeting} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
