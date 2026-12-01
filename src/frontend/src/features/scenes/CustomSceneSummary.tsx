import type { ModerationStatus } from "../../api/products";
import type { OrganizerSceneResponse, SceneAvatarResponse, SceneTarget } from "../../api/scenes";
import { OWN_SCENE_NAME } from "./customScene";
import { SceneAvatar } from "./SceneAvatar";
import { seatCountLabel } from "./sceneLayout";

const TAG = "inline-flex items-center rounded-full px-2 py-px text-[11px] font-extrabold";

/** An own scene image's moderation state: „Odrzucone” or „W weryfikacji”; nothing once approved. */
export function SceneMediaStatusTag({ status }: { status: ModerationStatus }) {
  if (status === "APPROVED") return null;
  return status === "REJECTED" ? (
    <span className={`${TAG} bg-danger-soft text-danger`}>Odrzucone</span>
  ) : (
    <span className={`${TAG} bg-accent-soft text-accent-fg`}>W weryfikacji</span>
  );
}

/** The thumbnail: the own avatar, else the own background in its crop, else
 * the template's avatar. A rejected image is not shown. */
function thumbnail(scene: OrganizerSceneResponse): SceneAvatarResponse | null {
  const { avatar, background } = scene;
  if (avatar && avatar.status !== "REJECTED") return { url: avatar.url, thumb_url: avatar.thumb_url, fit: null };
  if (background && background.status !== "REJECTED") {
    return { url: background.url, thumb_url: background.thumb_url, fit: scene.background_fit };
  }
  return scene.template?.avatar ?? null;
}

interface CustomSceneSummaryProps {
  scene: OrganizerSceneResponse;
  /** A group is named by its template; a term is „Ten termin” with the template as a bullet. */
  target: SceneTarget;
}

/** A customized scene at a glance: a 4:5 thumbnail, „✓ Dostosowano” and
 * what is the owner's own (layout, background with its dim, avatar), each
 * own image with its moderation tag. */
export function CustomSceneSummary({ scene, target }: CustomSceneSummaryProps) {
  const templateName = scene.template?.name ?? null;
  const title = target === "group" ? (templateName ?? OWN_SCENE_NAME) : "Ten termin";
  const layout = scene.layout_customized ? scene.layout : null;
  return (
    <div className="flex items-center gap-3.5">
      <SceneAvatar
        avatar={thumbnail(scene)}
        fallbackInitial={title.charAt(0).toUpperCase()}
        initialClassName="text-[28px]"
        className="aspect-[4/5] w-[92px] flex-none rounded-xl"
      />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <b className="text-[15px] text-ink">{title}</b>
          <span className={`${TAG} bg-primary-soft text-primary-fg`}>✓ Dostosowano</span>
        </p>
        <ul className="mt-1.5 list-disc pl-[18px] text-[13px] text-ink-soft">
          {target === "term" && <li>{templateName ? `Szablon: ${templateName}` : "Bez szablonu"}</li>}
          {layout && (
            <li>
              Własny układ: {seatCountLabel(layout.seats.length)} + reszta {layout.rest}
            </li>
          )}
          {scene.background && (
            <li>
              Własne tło (przyciemnienie {scene.background_dim}%) <SceneMediaStatusTag status={scene.background.status} />
            </li>
          )}
          {scene.avatar ? (
            <li>
              Własny awatar <SceneMediaStatusTag status={scene.avatar.status} />
            </li>
          ) : (
            <li>Awatar: tło sceny</li>
          )}
        </ul>
      </div>
    </div>
  );
}
