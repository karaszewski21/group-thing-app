import type { MySceneResponse } from "../../api/scenes";
import { FOCUS_CLASS } from "../../components/shared/chipStyles";
import { useMyPlan } from "../../hooks/useMyPlan";
import { Link } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import { SceneAvatar } from "./SceneAvatar";
import { limitMessage } from "./sceneUsage";

const FAN = [
  "-rotate-12 -translate-x-9 translate-y-1.5",
  "rotate-12 translate-x-9 translate-y-1.5",
  "-translate-y-1",
];
const ACTION = `inline-flex min-h-11 items-center justify-center rounded-full px-5 text-[15px] font-extrabold no-underline ${FOCUS_CLASS}`;

interface SceneLimitBannerProps {
  scenes: MySceneResponse[];
  max: number;
  /** Id of the message, for the `aria-describedby` of a blocked create control. */
  messageId?: string;
  /** Adds the way to „Moje sceny”, where scenes are deleted; off on that page. */
  withLibraryLink?: boolean;
}

/** The own-scene limit is used up: the caller's scenes fanned out, why no new
 * one fits, and the way on — an Organization with its higher limit for a
 * person, deleting an unused scene for everyone. */
export function SceneLimitBanner({ scenes, max, messageId, withLibraryLink = false }: SceneLimitBannerProps) {
  const { data: plan } = useMyPlan();
  const upgradeMax = plan?.upgrade?.limits.scenes ?? 0;
  const canUpgrade = upgradeMax > max;

  return (
    <section
      aria-label="Limit scen"
      className="flex flex-col items-center gap-4 overflow-hidden rounded-[22px] border border-line bg-gradient-to-br from-accent-soft to-primary-soft px-5 py-5 text-ink min-[720px]:flex-row min-[720px]:gap-7 min-[720px]:px-7"
    >
      <div aria-hidden="true" className="relative h-[124px] w-[176px] flex-none">
        {scenes.slice(0, FAN.length).map((scene, i) => (
          <div
            key={scene.id}
            className={`absolute top-3 left-1/2 -ml-10 w-20 rounded-2xl border-[3px] border-paper bg-paper shadow-[0_10px_22px_-10px_rgba(19,38,29,0.5)] ${FAN[i]}`}
          >
            <SceneAvatar
              avatar={scene.avatar}
              fallbackInitial={scene.name.charAt(0).toUpperCase()}
              initialClassName="text-[28px]"
              className="aspect-[4/5] w-full rounded-[13px]"
            />
          </div>
        ))}
        <span className="absolute right-1 bottom-0 rounded-full bg-orange px-2.5 py-0.5 text-[13px] font-extrabold text-ink">
          {scenes.length}/{max}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-center min-[720px]:text-left">
        <h3 className="font-serif text-[20px] leading-tight font-extrabold">
          {canUpgrade ? "Rozkręcasz się! Czas na więcej scen" : "Masz komplet scen"}
        </h3>
        <p id={messageId} className="text-sm">
          {limitMessage(scenes.length, max)}
        </p>
        {canUpgrade && (
          <p className="text-sm">
            Z organizacją zmieścisz do <strong>{upgradeMax}</strong> własnych scen.
          </p>
        )}
        {(canUpgrade || withLibraryLink) && (
          <div className="mt-2.5 flex flex-wrap justify-center gap-2 min-[720px]:justify-start">
            {canUpgrade && (
              <Link to={viewPath("organization")} className={`${ACTION} bg-primary text-on-primary hover:brightness-95`}>
                Załóż organizację
              </Link>
            )}
            {withLibraryLink && (
              <Link
                to={viewPath("scenes")}
                className={`${ACTION} border-[1.5px] border-line-strong bg-paper text-ink hover:border-primary`}
              >
                Moje sceny
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
