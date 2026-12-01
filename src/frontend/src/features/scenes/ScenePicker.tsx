import { useRef, type KeyboardEvent, type ReactNode } from "react";
import type { SceneAvatarResponse, SceneResponse } from "../../api/scenes";
import { nextIndex } from "../../components/shared/rovingIndex";
import { useSceneTemplates } from "../../hooks/useSceneTemplates";
import { OWN_SCENE_NAME } from "./customScene";
import { SceneAvatar } from "./SceneAvatar";
import { SCENE_CATEGORY_LABELS, seatCountLabel } from "./sceneLayout";

/** A group's or term's own pick and its resolved scene, as the API returns them. */
export interface SceneSource {
  scene_template_id: string | null;
  scene: SceneResponse | null;
}

interface ScenePickerProps {
  variant: "group" | "term";
  /** The picked template id; `null` is the first option (the default, or as in the group). */
  value: string | null;
  onChange: (id: string | null) => void;
  idPrefix: string;
  /** The saved row being edited: a template it still points to after the
   * admin unpublished it is shown from its resolved `scene`. */
  saved?: SceneSource | null;
  /** The term's group, which names the term's first option. */
  group?: SceneSource | null;
  /** An edit screen: the edit copy, which mentions customizing. */
  editing?: boolean;
  /** Group edit of a customized scene: shown above the tiles, which then follow under „Zmień szablon”. */
  summary?: ReactNode;
  /** Term edit of a customized term: the „Ten termin” option after the first one. */
  customOption?: CustomOption;
  /** „Dostosuj” and „Przywróć szablon”: after the summary or the custom option, else after the tiles. */
  actions?: ReactNode;
}

interface CustomOption {
  content: ReactNode;
  checked: boolean;
  onSelect: () => void;
}

interface Option {
  key: string;
  id: string | null;
  label: string;
  subtitle: string;
  avatar: SceneAvatarResponse | null;
  /** The unpublished saved template: selectable only while it is still the value. */
  unavailable: boolean;
}

const NULL_KEY = "none";
const CUSTOM_KEY = "custom";
const CUSTOM_OPTION_LABEL = "Ten termin, dostosowano";
const UNAVAILABLE_BADGE = "niedostępny – wycofany przez admina";

const COPY = {
  group: {
    title: "Scena spotkań",
    intro: "Scena pokazuje się na stronie terminu i na kaflach w wyszukiwarce.",
    editIntro: "Wybierz scenę albo dostosuj ją do swojej grupy.",
  },
  term: {
    title: "Wygląd spotkania",
    intro: "Domyślnie termin wygląda jak grupa. Możesz wybrać inną scenę tylko dla tego spotkania.",
    editIntro: "Domyślnie termin wygląda jak grupa.",
  },
} as const;
const TERM_TILES_LABEL = "Inny szablon tylko dla tego terminu";
const GROUP_TILES_LABEL = "Zmień szablon";
const CATEGORY_HEADING = "text-[12px] font-extrabold uppercase tracking-[.06em] text-ink-soft";

function sceneName(scene: SceneResponse): string {
  return scene.name ?? OWN_SCENE_NAME;
}

function groupFirstOption(defaultScene: SceneResponse | null): Option {
  return defaultScene
    ? {
        key: NULL_KEY,
        id: null,
        label: `Domyślna scena (${sceneName(defaultScene)})`,
        subtitle: "Ustawiona przez administratora. Zmieni się, gdy admin wybierze inną.",
        avatar: defaultScene.avatar,
        unavailable: false,
      }
    : {
        key: NULL_KEY,
        id: null,
        label: "Bez sceny",
        subtitle: "Na stronie terminu nie będzie sceny; kafle pokażą awatar systemowy.",
        avatar: null,
        unavailable: false,
      };
}

/** `returns`: the term owns a customized scene, so this option goes back to the group's. */
function termFirstOption(group: SceneSource | null, returns: boolean): Option {
  const scene = group?.scene ?? null;
  const base = { key: NULL_KEY, id: null, avatar: scene?.avatar ?? null, unavailable: false };
  const option = (label: string, subtitle: string): Option => ({
    ...base,
    label,
    subtitle: returns ? "Wraca do sceny grupy." : subtitle,
  });
  if (scene && (group?.scene_template_id || scene.customized)) {
    const suffix = scene.customized ? ", dostosowano" : "";
    return option(`Jak w grupie (${sceneName(scene)}${suffix})`, "Zmiany sceny grupy zmienią też ten termin.");
  }
  if (scene) {
    return option(
      `Jak w grupie (Domyślna scena: ${sceneName(scene)})`,
      "Grupa nie ma własnej sceny – działa domyślna admina.",
    );
  }
  return option("Jak w grupie (brak sceny)", "Ani grupa, ani admin nie mają sceny.");
}

type TemplateScene = SceneResponse & { id: string };

/** A scene with a template behind it; only a template-less custom scene has no id. */
function isTemplate(scene: SceneResponse): scene is TemplateScene {
  return scene.id !== null;
}

function sceneOption(scene: TemplateScene, unavailable: boolean): Option {
  return {
    key: scene.id,
    id: scene.id,
    label: sceneName(scene),
    subtitle: seatCountLabel(scene.layout.seats.length),
    avatar: scene.avatar,
    unavailable,
  };
}

/** The scene radio group of the group edit form and the term forms: the
 * `null` option first, then the published templates under their category
 * headings, in the `LayoutTab` pattern (roving tabindex, arrows move and
 * select). Edit screens add the summary or the custom option of a
 * customized scene and the host's actions. */
export function ScenePicker({
  variant,
  value,
  onChange,
  idPrefix,
  saved = null,
  group = null,
  editing = false,
  summary,
  customOption,
  actions,
}: ScenePickerProps) {
  const { data, loading, error, refetch } = useSceneTemplates();
  const optionRefs = useRef(new Map<string, HTMLElement>());
  const { title } = COPY[variant];
  const intro = editing ? COPY[variant].editIntro : COPY[variant].intro;
  const titleId = `${idPrefix}-scene-title`;
  const introId = `${idPrefix}-scene-intro`;

  if (loading || error) {
    return (
      <section aria-labelledby={titleId} className="flex flex-col gap-2">
        <h3 id={titleId} className="font-serif text-[18px] font-extrabold text-ink">
          {title}
        </h3>
        {error ? (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-danger-soft px-3.5 py-3 text-[13px] text-danger">
            <p className="font-semibold">Nie udało się wczytać scen.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-full border border-danger px-3 py-1 text-[12px] font-extrabold"
            >
              Spróbuj ponownie
            </button>
          </div>
        ) : (
          <div role="status" aria-label="Wczytywanie scen" className="grid grid-cols-3 gap-2.5 min-[720px]:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-cream" />
            ))}
          </div>
        )}
      </section>
    );
  }

  const templates = data.templates.filter(isTemplate);
  const defaultScene = templates.find((t) => t.id === data.default_template_id) ?? null;
  const first =
    variant === "group" ? groupFirstOption(defaultScene) : termFirstOption(group, customOption !== undefined);
  const savedId = saved?.scene_template_id ?? null;
  const savedScene = saved?.scene ?? null;
  const savedUnpublished =
    savedScene && isTemplate(savedScene) && savedScene.id === savedId && !templates.some((t) => t.id === savedId)
      ? savedScene
      : null;

  const sections = SCENE_CATEGORY_LABELS.map(([category, label]) => ({
    category,
    label,
    options: [
      ...templates.filter((t) => t.category === category).map((t) => sceneOption(t, false)),
      ...(savedUnpublished?.category === category ? [sceneOption(savedUnpublished, true)] : []),
    ],
  })).filter((section) => section.options.length > 0);

  const custom: Option | null = customOption
    ? { key: CUSTOM_KEY, id: null, label: CUSTOM_OPTION_LABEL, subtitle: "", avatar: null, unavailable: false }
    : null;
  const ordered = [first, ...(custom ? [custom] : []), ...sections.flatMap((section) => section.options)];
  const checkedKey = customOption?.checked ? CUSTOM_KEY : (value ?? NULL_KEY);
  const disabled = (option: Option) => option.unavailable && option.key !== checkedKey;
  const selectable = ordered.filter((option) => !disabled(option));

  function select(option: Option) {
    if (option.key === CUSTOM_KEY) customOption?.onSelect();
    else onChange(option.id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>, option: Option) {
    const next = nextIndex(event.key, selectable.indexOf(option), selectable.length);
    if (next === null) return;
    event.preventDefault();
    const target = selectable[next];
    select(target);
    optionRefs.current.get(target.key)?.focus();
  }

  function registerRef(key: string) {
    return (element: HTMLElement | null) => {
      if (element) optionRefs.current.set(key, element);
      else optionRefs.current.delete(key);
    };
  }

  const optionFrame = (checked: boolean) =>
    `relative rounded-2xl border-2 bg-paper text-left font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${
      checked ? "border-primary ring-[3px] ring-primary-soft" : "border-line"
    }`;
  const checkMark = (
    <span
      aria-hidden="true"
      className="absolute right-2 top-2 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-primary text-[13px] font-extrabold text-on-primary"
    >
      ✓
    </span>
  );

  function renderOption(option: Option, layout: "row" | "tile") {
    const checked = option.key === checkedKey;
    const isDisabled = disabled(option);
    const base = `${idPrefix}-scene-${option.key}`;
    return (
      <button
        key={option.key}
        ref={registerRef(option.key)}
        type="button"
        role="radio"
        aria-checked={checked}
        aria-disabled={isDisabled || undefined}
        aria-labelledby={`${base}-label`}
        aria-describedby={[`${base}-subtitle`, option.unavailable ? `${base}-badge` : null].filter(Boolean).join(" ")}
        tabIndex={checked ? 0 : -1}
        onClick={() => {
          if (!isDisabled) select(option);
        }}
        onKeyDown={(event) => handleKeyDown(event, option)}
        className={`${optionFrame(checked)} ${isDisabled ? "cursor-not-allowed" : ""} ${
          layout === "row" ? "flex min-h-[44px] w-full items-center gap-3 p-2" : "flex flex-col p-1.5"
        }`}
      >
        <SceneAvatar
          avatar={option.avatar}
          fallbackInitial={option.label.charAt(0).toUpperCase()}
          initialClassName={layout === "row" ? "text-[24px]" : "text-[32px]"}
          className={`aspect-[4/5] flex-none ${layout === "row" ? "w-16 rounded-[10px]" : "w-full rounded-xl"} ${
            option.unavailable ? "grayscale" : ""
          }`}
        />
        <span className="flex min-w-0 flex-col">
          <span id={`${base}-label`} className={`font-bold text-ink ${layout === "row" ? "text-sm" : "mt-1.5 text-[13px]"}`}>
            {option.label}
          </span>
          <span id={`${base}-subtitle`} className={layout === "row" ? "text-[13px] text-ink-soft" : "text-[11px] text-ink-soft"}>
            {option.subtitle}
          </span>
          {option.unavailable && (
            <span
              id={`${base}-badge`}
              className="mt-1 self-start rounded-md bg-danger-soft px-1.5 py-px text-[10px] font-bold text-danger"
            >
              {UNAVAILABLE_BADGE}
            </span>
          )}
        </span>
        {checked && checkMark}
      </button>
    );
  }

  /** The customized term as a radio: a `div`, since the summary holds a list. */
  function renderCustomOption(option: Option, content: ReactNode) {
    const checked = checkedKey === CUSTOM_KEY;
    return (
      <div
        ref={registerRef(option.key)}
        role="radio"
        aria-checked={checked}
        aria-label={option.label}
        tabIndex={checked ? 0 : -1}
        onClick={() => select(option)}
        onKeyDown={(event) => {
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            select(option);
            return;
          }
          handleKeyDown(event, option);
        }}
        className={`${optionFrame(checked)} mt-2.5 cursor-pointer p-2.5`}
      >
        {content}
        {checked && checkMark}
      </div>
    );
  }

  const actionsBlock = actions ? <div className="mt-3 flex flex-wrap items-center gap-2.5">{actions}</div> : null;

  return (
    <div role="radiogroup" aria-labelledby={titleId} aria-describedby={introId} className="flex flex-col">
      <h3 id={titleId} className="font-serif text-[18px] font-extrabold text-ink">
        {title}
      </h3>
      <p id={introId} className="mb-2 mt-1 text-[13px] text-ink-soft">
        {intro}
      </p>
      {summary && (
        <>
          <div className="rounded-2xl border-2 border-primary bg-paper p-2.5 ring-[3px] ring-primary-soft">{summary}</div>
          {actionsBlock}
          <h4 className={`mb-1.5 mt-4 ${CATEGORY_HEADING}`}>{GROUP_TILES_LABEL}</h4>
        </>
      )}
      {renderOption(first, "row")}
      {custom && customOption && (
        <>
          {renderCustomOption(custom, customOption.content)}
          {actionsBlock}
        </>
      )}
      {variant === "term" && editing && <p className="mt-4 text-[13px] font-extrabold text-ink">{TERM_TILES_LABEL}</p>}
      {sections.map((section) => (
        <div key={section.category}>
          <h4 className={`mb-1.5 mt-3.5 ${CATEGORY_HEADING}`}>{section.label}</h4>
          <div className="grid grid-cols-3 gap-2.5 min-[720px]:grid-cols-5">
            {section.options.map((option) => renderOption(option, "tile"))}
          </div>
        </div>
      ))}
      {!summary && !custom && actionsBlock}
      {variant === "term" && !editing && value !== null && (
        <p className="mt-2.5 rounded-xl bg-primary-soft px-3 py-2 text-[13px] text-ink">
          Ten termin ma inną scenę niż grupa.
        </p>
      )}
    </div>
  );
}
