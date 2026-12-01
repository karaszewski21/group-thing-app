"use client";

import { useId } from "react";
import { Link } from "../../../routing/navigation";
import { groupEditPath } from "../../../routing/paths";
import { GroupVisualization } from "../components/visualization/GroupVisualization";
import { ATTENDEE_LIST_ELEMENT_ID } from "../components/termSectionTypes";
import { buildVisualizationFamilies } from "../termViewModel";
import { useTermPage } from "../TermPageContext";

/** "+N" on the scene: bring the whole attendee list into view. */
function showAttendeeList() {
  const list = document.getElementById(ATTENDEE_LIST_ELEMENT_ID);
  list?.scrollIntoView({ behavior: "smooth", block: "start" });
  list?.focus({ preventScroll: true });
}

/** The organizer's prompt when no scene applies to the term; participants see nothing. */
function AddSceneHint({ groupId }: { groupId: string }) {
  return (
    <div className="mx-5 flex items-center gap-3 rounded-2xl border border-dashed border-primary bg-primary-soft px-3.5 py-3">
      <span aria-hidden="true" className="text-2xl">
        🎭
      </span>
      <div className="min-w-0 flex-1">
        <b className="block text-ink">Dodaj scenę grupy</b>
        <span className="text-[13px] text-ink-soft">
          Scena pokaże uczestników jak przy ognisku albo na boisku. Widzisz to tylko Ty jako organizator.
        </span>
      </div>
      <Link
        to={groupEditPath(groupId)}
        className="flex min-h-11 flex-none items-center rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        Wybierz scenę
      </Link>
    </div>
  );
}

/** "Kto przychodzi": the term's resolved scene with the signed-up families;
 * picking a family jumps to its entry in the attendee list. Without a scene,
 * only the organizer gets a hint to pick one. */
export function TermVisualization() {
  const { view, activePartyId, selectAttendee } = useTermPage();
  const headingId = useId();
  const { group } = view;
  const scene = group.term?.scene ?? null;
  if (scene === null) return view.isOrganizer ? <AddSceneHint groupId={group.id} /> : null;
  return (
    <section aria-labelledby={headingId} className="mx-5 rounded-[30px] bg-primary-soft px-4 pt-4 pb-4">
      <h3 id={headingId} className="mb-3 font-serif text-base font-bold text-ink">
        Kto przychodzi
      </h3>
      <div className="mx-auto max-w-80">
        <GroupVisualization
          scene={scene}
          organizerName={group.organizer_display_name ?? ""}
          families={buildVisualizationFamilies(group, view.viewerPartyId)}
          activeFamilyId={activePartyId}
          onSelectFamily={selectAttendee}
          onShowAll={showAttendeeList}
        />
      </div>
    </section>
  );
}
