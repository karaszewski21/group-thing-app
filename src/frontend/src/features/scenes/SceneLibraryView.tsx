import { useId, type ReactNode } from "react";
import type { MySceneResponse, SceneResponse } from "../../api/scenes";
import { FOCUS_CLASS } from "../../components/shared/chipStyles";
import { useMyScenes } from "../../hooks/useMyScenes";
import { useSceneTemplates } from "../../hooks/useSceneTemplates";
import { Link } from "../../routing/navigation";
import { SCENE_NEW_PATH, scenePath } from "../../routing/paths";
import { SceneAvatar } from "./SceneAvatar";
import { SCENE_CATEGORY_LABELS, seatCountLabel } from "./sceneLayout";
import { SceneLimitBanner } from "./SceneLimitBanner";
import { limitMessage, sceneUsageLabel } from "./sceneUsage";

const TILES = "grid grid-cols-2 gap-3 min-[720px]:grid-cols-4";
const TILE = "flex flex-col rounded-[18px] border border-line bg-paper p-2 text-ink";
const TAG = "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold";
const BOX = "rounded-xl px-3 py-2 text-[13px]";
const NEW_BUTTON = `inline-flex min-h-10 items-center rounded-xl border px-3.5 text-sm font-bold ${FOCUS_CLASS}`;
const NEW_TILE = `flex h-full min-h-[200px] w-full flex-col items-center justify-center rounded-[18px] border-2 border-dashed border-line-strong bg-paper font-extrabold text-primary-fg ${FOCUS_CLASS}`;
const ALERT = "text-[12.5px] font-semibold text-danger";
const RETRY = `mt-2 inline-flex min-h-10 items-center rounded-full border-[1.5px] border-line bg-paper px-3.5 text-sm font-extrabold text-ink hover:bg-cream ${FOCUS_CLASS}`;
const SECTION_HEAD = "mb-2.5 flex items-baseline justify-between gap-2.5";
const H2 = "font-serif text-[20px] font-extrabold text-ink";

/** „Sceny” (/scenes): the caller's own scenes, which open in the scene
 * editor, and the read-only system templates. */
export function SceneLibraryView() {
  return (
    <>
      <OwnScenes />
      <SystemScenes />
    </>
  );
}

/* ---------------- „Moje sceny” ---------------- */

function OwnScenes() {
  const { data, loading, error, refetch } = useMyScenes();
  const headingId = useId();
  const noticeId = useId();

  let body: ReactNode;
  let counter: string | null = null;
  if (loading) {
    body = <TileSkeleton label="Wczytywanie Twoich scen" />;
  } else if (error) {
    body = <LoadError message={error} retry={refetch} />;
  } else {
    const { scenes, max_scenes: max } = data;
    const atLimit = scenes.length >= max;
    counter = `${scenes.length} z ${max}`;
    const notice = atLimit && scenes.length > 0 ? (
      <SceneLimitBanner scenes={scenes} max={max} messageId={noticeId} />
    ) : atLimit ? (
      <p id={noticeId} className={`${BOX} bg-accent-soft text-accent-fg`}>
        {limitMessage(scenes.length, max)}
      </p>
    ) : scenes.length === 0 ? (
      <p className={`${BOX} bg-primary-soft text-ink`}>
        Nie masz jeszcze własnej sceny. Ułóż miejsca, dodaj tło i używaj jej w swoich grupach.
      </p>
    ) : null;

    body =
      scenes.length === 0 ? (
        <>
          {notice}
          <div className="mt-2.5">
            {atLimit ? (
              <DisabledNewScene describedBy={noticeId} className={`${NEW_BUTTON} border-line-strong bg-paper text-ink`} />
            ) : (
              <Link to={SCENE_NEW_PATH} className={`${NEW_BUTTON} border-primary bg-primary text-on-primary`}>
                ＋ Nowa scena
              </Link>
            )}
          </div>
        </>
      ) : (
        <>
          {notice && <div className="mb-2.5">{notice}</div>}
          <ul aria-labelledby={headingId} className={TILES}>
            <li>
              {atLimit ? (
                <DisabledNewScene describedBy={noticeId} className={`${NEW_TILE} cursor-not-allowed opacity-50`} />
              ) : (
                <Link to={SCENE_NEW_PATH} aria-label={NEW_SCENE_NAME} className={`${NEW_TILE} hover:border-primary`}>
                  <NewSceneLabel />
                </Link>
              )}
            </li>
            {scenes.map((scene) => (
              <li key={scene.id}>
                <OwnSceneTile scene={scene} />
              </li>
            ))}
          </ul>
        </>
      );
  }

  return (
    <section aria-labelledby={headingId} className="mb-5">
      <div className={SECTION_HEAD}>
        <h2 id={headingId} className={H2}>
          Moje sceny
        </h2>
        {counter && <span className="text-[13px] text-ink-soft">{counter}</span>}
      </div>
      {body}
    </section>
  );
}

/** The create control's accessible name, distinct from the default draft
 * name „Nowa scena” that new scenes carry in the same list. */
const NEW_SCENE_NAME = "Utwórz nową scenę";

function NewSceneLabel() {
  return (
    <>
      <span aria-hidden="true" className="text-[22px]">
        ＋
      </span>
      <span>Nowa scena</span>
    </>
  );
}

/** „＋ Nowa scena” at the limit: focusable, described by the limit notice,
 * and inert on click. */
function DisabledNewScene({ describedBy, className }: { describedBy: string; className: string }) {
  return (
    <button
      type="button"
      aria-disabled="true"
      aria-label={NEW_SCENE_NAME}
      aria-describedby={describedBy}
      onClick={(event) => event.preventDefault()}
      className={className}
    >
      <NewSceneLabel />
    </button>
  );
}

function OwnSceneTile({ scene }: { scene: MySceneResponse }) {
  const { seats, rest } = scene.layout;
  return (
    <Link to={scenePath(scene.id)} className={`${TILE} h-full hover:border-line-strong ${FOCUS_CLASS}`}>
      <SceneAvatar
        avatar={scene.avatar}
        fallbackInitial={scene.name.charAt(0).toUpperCase()}
        className={`aspect-[4/5] w-full rounded-2xl ${scene.blocked ? "opacity-55 grayscale" : ""}`}
      />
      <span className="mt-2 text-sm font-bold">{scene.name}</span>
      <span className="text-xs text-ink-soft">
        {seatCountLabel(seats.length)}
        {rest > 0 && ` + reszta ${rest}`}
      </span>
      <span className="mt-1">
        {scene.blocked ? (
          <span className={`${TAG} bg-danger-soft text-danger`}>Zablokowana przez administratora</span>
        ) : scene.usage.groups + scene.usage.terms > 0 ? (
          <span className={`${TAG} bg-primary-soft text-primary-fg`}>{sceneUsageLabel(scene.usage)}</span>
        ) : (
          <span className={`${TAG} bg-cream text-ink-soft`}>{sceneUsageLabel(scene.usage)}</span>
        )}
      </span>
      {!scene.blocked && (
        <span className="mt-2 flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-cream text-[13px] font-extrabold text-primary-fg">
          <span aria-hidden="true">✏️</span>
          Edytuj
        </span>
      )}
    </Link>
  );
}

/* ---------------- „Systemowe” ---------------- */

function SystemScenes() {
  const { data, loading, error, refetch } = useSceneTemplates();
  const headingId = useId();

  let body: ReactNode;
  if (loading) {
    body = <TileSkeleton label="Wczytywanie scen systemowych" />;
  } else if (error) {
    body = <LoadError message={error} retry={refetch} />;
  } else {
    const sections = SCENE_CATEGORY_LABELS.map(([category, label]) => ({
      category,
      label,
      templates: data.templates.filter((t) => t.category === category),
    })).filter((section) => section.templates.length > 0);
    body = sections.map((section) => (
      <SystemCategory key={section.category} label={section.label} templates={section.templates} />
    ));
  }

  return (
    <section aria-labelledby={headingId}>
      <div className={SECTION_HEAD}>
        <h2 id={headingId} className={H2}>
          Domyślne
        </h2>
      </div>
      {body}
    </section>
  );
}

function SystemCategory({ label, templates }: { label: string; templates: SceneResponse[] }) {
  const headingId = useId();
  return (
    <>
      <h3
        id={headingId}
        className="mt-3.5 mb-1.5 text-xs font-extrabold tracking-[0.06em] text-ink-soft uppercase"
      >
        {label}
      </h3>
      <ul aria-labelledby={headingId} className={TILES}>
        {templates.map((template) => (
          <li key={template.id} className={TILE}>
            <SceneAvatar
              avatar={template.avatar}
              fallbackInitial={template.name.charAt(0).toUpperCase()}
              className="aspect-[4/5] w-full rounded-2xl"
            />
            <span className="mt-2 text-sm font-bold">{template.name}</span>
            <span className="text-xs text-ink-soft">{seatCountLabel(template.layout.seats.length)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ---------------- loading and error ---------------- */

function TileSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className={TILES}>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="aspect-[4/5] animate-pulse rounded-[18px] bg-cream" />
      ))}
    </div>
  );
}

function LoadError({ message, retry }: { message: string; retry: () => Promise<void> }) {
  return (
    <div>
      <p role="alert" className={ALERT}>
        {message}
      </p>
      <button type="button" onClick={() => void retry()} className={RETRY}>
        Spróbuj ponownie
      </button>
    </div>
  );
}
