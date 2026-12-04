"use client";

import { OrganizerChip } from "../../../components/shared/OrganizerChip";
import { SceneView } from "../../scenes/SceneView";
import { ATTENDEE_LIST_ELEMENT_ID } from "../components/termSectionTypes";
import { buildVisualizationFamilies, organizerPageSegment } from "../termViewModel";
import { useTermPage } from "../TermPageContext";

/** "+N" on the scene: bring the whole attendee list into view. */
function showAttendeeList() {
  const list = document.getElementById(ATTENDEE_LIST_ELEMENT_ID);
  list?.scrollIntoView({ behavior: "smooth", block: "start" });
  list?.focus({ preventScroll: true });
}

/**
 * The class's showcase at the top of the page: today the term's resolved
 * scene with the signed-up families, edge to edge on a phone and rounded
 * only at the bottom, with the organizer's chip in its top-right corner. No
 * heading or counts: the avatars and the empty seats say who is coming.
 * Picking a family jumps to its entry in the attendee list.
 * Nothing without a scene (the organizer's hint is `TermSceneHint`). A short
 * presentation video can join the scene here later.
 */
export function TermShowcase() {
  const { view, activePartyId, selectAttendee } = useTermPage();
  const { group } = view;
  const scene = group.term?.scene ?? null;
  if (scene === null) return null;
  return (
    <section aria-label="Kto przychodzi" className="relative @4xl:mt-1 @4xl:max-w-130">
      <OrganizerChip organizerName={group.organizer_display_name} organizerSlug={organizerPageSegment(group)} />
      <SceneView
        scene={scene}
        organizerName={group.organizer_display_name ?? ""}
        families={buildVisualizationFamilies(group, view.viewerPartyId)}
        activeFamilyId={activePartyId}
        onSelectFamily={selectAttendee}
        onShowAll={showAttendeeList}
        roundedClass="rounded-b-[32px] @4xl:rounded-[32px]"
      />
    </section>
  );
}
