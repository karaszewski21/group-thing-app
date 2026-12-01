import { useEffect } from "react";
import type { GroupResponse } from "../../api/groups";
import { useAppParams } from "../../routing/navigation";
import { useAppData } from "../panel/appDataStore";
import { CustomSceneSummary } from "../scenes/CustomSceneSummary";
import { SceneCustomizeControls } from "../scenes/SceneCustomizeControls";
import { ScenePicker } from "../scenes/ScenePicker";
import { GroupFormFields, isDescriptionTooLong } from "./GroupFormFields";
import { parseCapacity, parsePayment } from "../../utils/appHelpers";

const TITLE = "Edytuj grupę";
const ID_PREFIX = "edit-group";

interface GroupSceneSectionProps {
  group: GroupResponse;
  value: string | null;
  onChange: (sceneTemplateId: string | null) => void;
}

/** „Scena spotkań” of the group edit form: the template tiles, or the
 * summary of the customized scene, with „Dostosuj” (while a `scene.editor`
 * plugin is enabled) and „Przywróć szablon”. A template change on an own
 * layout asks first and is saved with the form; a restore asks and is saved
 * at once. Closing the editor drops an unsaved template pick, which would
 * otherwise clear the layout just made. The edit page is reachable only for the group's active organizer. */
function GroupSceneSection({ group, value, onChange }: GroupSceneSectionProps) {
  return (
    <SceneCustomizeControls
      target="group"
      id={group.id}
      editorTitle={group.name}
      customizeLabel="🎨 Dostosuj scenę"
      hint={{ id: `${ID_PREFIX}-scene-customize-hint`, text: "Ustaw miejsca, własne tło i awatar." }}
      onEditorClosed={() => onChange(group.scene_template_id)}
    >
      {({ customScene, actions, replacesOwnLayout, confirmTemplate }) => (
        <ScenePicker
          variant="group"
          value={value}
          onChange={(id) => {
            // Asked once: after a confirmed change the own layout is already given up.
            if (value === group.scene_template_id && id !== value && replacesOwnLayout) {
              confirmTemplate(id, () => onChange(id));
            } else {
              onChange(id);
            }
          }}
          idPrefix={ID_PREFIX}
          saved={group}
          editing
          summary={customScene ? <CustomSceneSummary scene={customScene} target="group" /> : undefined}
          actions={actions}
        />
      )}
    </SceneCustomizeControls>
  );
}

/** `/groups/:groupId/edit`: name, scene, visibility, default place
 * and capacity of a led group. The form is seeded from the group once per
 * id, so a silent reload never overwrites what is being typed; the form
 * state and the save (which then goes back to "Moje grupy") live in
 * AppDataContext. */
export function GroupEditView() {
  const { groupId = "" } = useAppParams();
  const {
    myGroups,
    editingGroupId,
    editGroupForm,
    editGroupError,
    busy,
    setEditGroupForm,
    startEditGroup,
    saveEditGroup,
  } = useAppData();
  const group = myGroups.find((g) => g.id === groupId) ?? null;
  const seeded = group !== null && editingGroupId === group.id;

  useEffect(() => {
    if (group && editingGroupId !== group.id) startEditGroup(group);
  }, [group, editingGroupId, startEditGroup]);

  if (!group) {
    return (
      <section aria-label={TITLE}>
        <p className="rounded-[22px] border border-line bg-paper p-5 text-sm text-ink-soft">
          Nie znaleziono tej grupy wśród grup, które prowadzisz.
        </p>
      </section>
    );
  }

  const invalid = !editGroupForm.name.trim() || parseCapacity(editGroupForm.defaultCapacity) === undefined ||
    isDescriptionTooLong(editGroupForm.description) ||
    parsePayment(editGroupForm.defaultPrice, editGroupForm.defaultPaymentUrl) === undefined;
  return (
    <section aria-label={TITLE}>
      {seeded && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && !invalid) void saveEditGroup();
          }}
          className="rounded-[22px] border border-line bg-paper p-5"
        >
          {editGroupError && (
            <p role="alert" className="mb-3 rounded-2xl bg-danger-soft px-3.5 py-3 text-[14px] font-bold text-danger">
              {editGroupError}
            </p>
          )}
          <GroupFormFields
            value={editGroupForm}
            onChange={setEditGroupForm}
            idPrefix={ID_PREFIX}
            fallbackLocation={group.default_location}
            scene={
              <GroupSceneSection
                group={group}
                value={editGroupForm.sceneTemplateId}
                onChange={(sceneTemplateId) => setEditGroupForm({ ...editGroupForm, sceneTemplateId })}
              />
            }
          />
          <button
            type="submit"
            disabled={busy || invalid}
            className="mt-4 w-full rounded-[13px] bg-mint px-5 py-3 text-[13.5px] font-extrabold text-white disabled:opacity-60"
          >
            Zapisz
          </button>
        </form>
      )}
    </section>
  );
}
