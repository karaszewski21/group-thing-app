import type { GroupResponse } from "../../api/groups";
import { FamilyIcon } from "../../components/shared/appIcons";
import { SceneView } from "../scenes/SceneView";

const NO_OP = () => {};

/** The group's scene at its own 4:5 proportions, empty seats and all; a
 * plain tile without one. Decorative: the name and details are in the text. */
export function GroupScene({ group }: { group: Pick<GroupResponse, "scene"> }) {
  return (
    <div aria-hidden="true" className="pointer-events-none w-full">
      {group.scene ? (
        <SceneView
          scene={group.scene}
          families={[]}
          organizerName=""
          activeFamilyId={null}
          onSelectFamily={NO_OP}
          onShowAll={NO_OP}
        />
      ) : (
        <div className="flex aspect-[4/5] w-full items-center justify-center rounded-[18px] bg-primary-soft text-primary-fg [&>svg]:h-8 [&>svg]:w-8">
          <FamilyIcon c="currentColor" />
        </div>
      )}
    </div>
  );
}
