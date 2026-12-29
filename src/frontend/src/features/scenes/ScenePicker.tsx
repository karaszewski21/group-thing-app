import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { SceneAvatarResponse, SceneResponse } from "../../api/scenes";
import { nextIndex } from "../../components/shared/rovingIndex";
import { useMyScenes } from "../../hooks/useMyScenes";
import { useSceneTemplates } from "../../hooks/useSceneTemplates";
import { Link, useAppPathname, useAppSearch, useNavigationState } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import { sceneCreatePath, sceneEditPath, type PickedSceneState } from "../../utils/appHelpers";
import { SceneAvatar } from "./SceneAvatar";
import { SceneChooserDialog, type ChooserSection } from "./SceneChooserDialog";
import { SCENE_CATEGORY_LABELS, seatCountLabel } from "./sceneLayout";
import { limitMessage } from "./sceneUsage";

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
  /** The saved row being edited: a value neither list offers (a withdrawn
   * template, a co-organizer's scene) is shown from its resolved `scene`. */
  saved?: SceneSource | null;
  /** The term's group, which names the term's first option. */
  group?: SceneSource | null;
  /** Shown before the title, e.g. a form's step number. */
  titlePrefix?: ReactNode;
}

interface Option {
  key: string;
  id: string | null;
  label: string;
  subtitle: string | null;
  /** `undefined` draws no image at all (a scene that cannot be shown). */
  avatar: SceneAvatarResponse | null | undefined;
  /** Selectable only while it is still the value (withdrawn, blocked or foreign). */
  unavailable: boolean;
  greyed: boolean;
  tag: { text: string; className: string } | null;
  note: string | null;
}

const NULL_KEY = "none";
const TILE_WIDTH = "w-[120px]";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const CREATE = `flex min-h-9 items-center rounded-full border-[1.5px] border-dashed border-line-strong bg-cream px-3 text-[13px] font-extrabold text-primary-fg no-underline ${FOCUS}`;
const UNPUBLISHED_TAG = { text: "niedostępny – wycofany przez admina", className: "rounded-md bg-danger-soft text-danger" };
const BLOCKED_TAG = { text: "Zablokowana przez administratora", className: "rounded-full bg-danger-soft text-danger" };
const FOREIGN_TAG = { text: "Scena innego organizatora", className: "rounded-full bg-accent-soft text-accent-fg" };
const FOREIGN_NOTE = "Możesz ją zostawić albo wybrać inną. Nie możesz jej edytować ani użyć w innych grupach.";
const NO_EXTRAS = { unavailable: false, greyed: false, tag: null, note: null } as const;

const COPY = {
  group: {
    title: "Scena spotkań",
    intro: "Scena pokazuje się na stronie terminu i na kaflach w wyszukiwarce.",
  },
  term: {
    title: "Wygląd spotkania",
    intro: "Domyślnie termin wygląda jak grupa. Możesz wybrać inną scenę tylko dla tego spotkania.",
  },
} as const;

function groupFirstOption(defaultScene: SceneResponse | null): Option {
  return defaultScene
    ? {
        key: NULL_KEY,
        id: null,
        label: `Domyślna`,
        subtitle: "",
        avatar: defaultScene.avatar,
        ...NO_EXTRAS,
      }
    : {
        key: NULL_KEY,
        id: null,
        label: "Bez sceny",
        subtitle: "Na stronie terminu nie będzie sceny; kafle pokażą awatar systemowy.",
        avatar: null,
        ...NO_EXTRAS,
      };
}

function termFirstOption(group: SceneSource | null): Option {
  const scene = group?.scene ?? null;
  const base = { key: NULL_KEY, id: null, avatar: scene?.avatar ?? null, ...NO_EXTRAS };
  if (scene && group?.scene_template_id) {
    return { ...base, label: `Jak w grupie (${scene.name})`, subtitle: "Zmiana sceny grupy zmieni też ten termin." };
  }
  if (scene) {
    return {
      ...base,
      label: `Jak w grupie (Domyślna scena: ${scene.name})`,
      subtitle: "Grupa nie ma własnej sceny – działa domyślna admina.",
    };
  }
  return { ...base, label: "Jak w grupie (brak sceny)", subtitle: "Ani grupa, ani admin nie mają sceny." };
}

function sceneOption(scene: SceneResponse, extras: Partial<Option> = {}): Option {
  return {
    key: scene.id,
    id: scene.id,
    label: scene.name,
    subtitle: seatCountLabel(scene.layout.seats.length),
    avatar: scene.avatar,
    ...NO_EXTRAS,
    ...extras,
  };
}

/** The saved value when neither list offers it: a withdrawn system template
 * (in its category), a co-organizer's own scene (`own`), or a scene the
 * group no longer resolves to, e.g. a blocked foreign one (`own`). */
function savedOutsideLists(saved: SceneSource | null): { own: Option | null; system: Option | null } {
  const savedId = saved?.scene_template_id ?? null;
  if (savedId === null) return { own: null, system: null };
  const scene = saved?.scene ?? null;
  if (scene?.id !== savedId) {
    const option: Option = {
      key: savedId,
      id: savedId,
      label: "Scena niedostępna",
      subtitle: null,
      avatar: undefined,
      ...NO_EXTRAS,
      unavailable: true,
    };
    return { own: option, system: null };
  }
  if (scene.is_user_scene) {
    return { own: sceneOption(scene, { unavailable: true, tag: FOREIGN_TAG, note: FOREIGN_NOTE }), system: null };
  }
  return { own: null, system: sceneOption(scene, { unavailable: true, greyed: true, tag: UNPUBLISHED_TAG }) };
}

/** The scene picker of the group edit form and the term forms: one radio
 * group in one horizontally scrolling row — the `null` option, the user's
 * own scenes, then the published system templates in category order — with
 * „✏️ Edytuj” (for a picked own scene), „＋ Utwórz” and „Wszystkie sceny” (opening `SceneChooserDialog` with every
 * scene by category) beside the title. The scene picked when the form opens,
 * or in the dialog, leads the row; a click in the row does not reorder it,
 * so the tiles never jump under the pointer or the arrow keys. Roving tabindex (the
 * `LayoutTab` pattern: arrows move and select). The create link has no guard:
 * the forms' drafts live in AppDataContext and survive the trip, and the
 * editor's „Gotowe” comes back here with the new scene picked. At the
 * own-scene limit the link is an inert button described by the limit note. */
export function ScenePicker({
  variant,
  value,
  onChange,
  idPrefix,
  saved = null,
  group = null,
  titlePrefix = null,
}: ScenePickerProps) {
  const [choosing, setChoosing] = useState(false);
  // Back from the scene editor's „Gotowe”: the new scene, picked once.
  const returned = useNavigationState<PickedSceneState>((state) => state.pickedScene?.picker === idPrefix)?.pickedScene;
  const returnTo = useAppPathname() + useAppSearch();
  const handledReturn = useRef<PickedSceneState["pickedScene"] | null>(null);
  const [leadKey, setLeadKey] = useState(returned?.sceneId ?? value ?? NULL_KEY);
  // The tile picked in the dialog, scrolled into the row once it is checked.
  const revealKey = useRef<string | null>(null);
  const templatesQuery = useSceneTemplates();
  const myScenesQuery = useMyScenes();
  const optionRefs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (!returned || handledReturn.current === returned) return;
    handledReturn.current = returned;
    onChange(returned.sceneId);
  }, [returned, onChange]);

  useEffect(() => {
    const key = revealKey.current;
    if (key === null || key !== (value ?? NULL_KEY)) return;
    revealKey.current = null;
    // Optional call: jsdom has no scrollIntoView.
    optionRefs.current.get(key)?.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [value]);
  const { title, intro } = COPY[variant];
  const titleId = `${idPrefix}-scene-title`;
  const introId = `${idPrefix}-scene-intro`;
  const noteId = `${idPrefix}-scene-note`;
  const limitId = `${idPrefix}-scene-limit`;
  const loading = templatesQuery.loading || myScenesQuery.loading;
  const failed = templatesQuery.error !== null || myScenesQuery.error !== null;

  if (loading || failed) {
    return (
      <section aria-labelledby={titleId} className="flex flex-col gap-2">
        <h3 id={titleId} className="flex items-center gap-2.5 font-serif text-[18px] font-extrabold text-ink">
          {titlePrefix}
          {title}
        </h3>
        {failed ? (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-danger-soft px-3.5 py-3 text-[13px] text-danger">
            <p className="font-semibold">Nie udało się wczytać scen.</p>
            <button
              type="button"
              onClick={() => {
                if (templatesQuery.error !== null) void templatesQuery.refetch();
                if (myScenesQuery.error !== null) void myScenesQuery.refetch();
              }}
              className="rounded-full border border-danger px-3 py-1 text-[12px] font-extrabold"
            >
              Spróbuj ponownie
            </button>
          </div>
        ) : (
          <div role="status" aria-label="Wczytywanie scen" className="flex gap-2.5 overflow-hidden">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className={`aspect-[4/5] flex-none animate-pulse rounded-2xl bg-cream ${TILE_WIDTH}`} />
            ))}
          </div>
        )}
      </section>
    );
  }

  const templates = templatesQuery.data.templates;
  const { scenes: myScenes, max_scenes: maxScenes } = myScenesQuery.data;
  const atLimit = myScenes.length >= maxScenes;
  const createPath = sceneCreatePath(returnTo, idPrefix);
  const editable = myScenes.find((scene) => scene.id === value && !scene.blocked) ?? null;
  const defaultScene = templates.find((t) => t.id === templatesQuery.data.default_template_id) ?? null;
  const first = variant === "group" ? groupFirstOption(defaultScene) : termFirstOption(group);
  const savedId = saved?.scene_template_id ?? null;
  const listed =
    savedId === null || myScenes.some((scene) => scene.id === savedId) || templates.some((t) => t.id === savedId);
  const outside = listed ? { own: null, system: null } : savedOutsideLists(saved);

  // An own blocked scene is offered only while it is the saved value.
  const mine = myScenes
    .filter((scene) => !scene.blocked || scene.id === savedId)
    .map((scene) =>
      scene.blocked ? sceneOption(scene, { unavailable: true, greyed: true, tag: BLOCKED_TAG }) : sceneOption(scene),
    );
  const byCategory = SCENE_CATEGORY_LABELS.map(([category, label]) => ({
    key: category,
    label,
    options: [
      ...templates.filter((t) => t.category === category).map((t) => sceneOption(t)),
      ...(outside.system && saved?.scene?.category === category ? [outside.system] : []),
    ],
  }));
  const defaults = [first, ...(outside.own ? [outside.own] : [])];
  const listedOptions = [...defaults, ...mine, ...byCategory.flatMap((c) => c.options)];
  const lead = listedOptions.find((option) => option.key === leadKey);
  const options = lead ? [lead, ...listedOptions.filter((option) => option !== lead)] : listedOptions;

  const valueKey = value ?? NULL_KEY;
  const disabled = (option: Option) => option.unavailable && option.key !== valueKey;
  // The tab stop: the checked option, else the first selectable one.
  const stop = (options.find((option) => option.key === valueKey) ?? options.find((option) => !disabled(option)))?.key;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, option: Option) {
    const selectable = options.filter((candidate) => !disabled(candidate));
    const next = nextIndex(event.key, selectable.indexOf(option), selectable.length);
    if (next === null) return;
    event.preventDefault();
    const target = selectable[next];
    onChange(target.id);
    optionRefs.current.get(target.key)?.focus();
  }

  function renderOption(option: Option) {
    const checked = option.key === valueKey;
    const isDisabled = disabled(option);
    const base = `${idPrefix}-scene-${option.key}`;
    const describedBy = [
      option.subtitle !== null ? `${base}-subtitle` : null,
      option.tag ? `${base}-tag` : null,
      option.note ? noteId : null,
    ].filter(Boolean);
    return (
      <button
        key={option.key}
        ref={(element) => {
          if (element) optionRefs.current.set(option.key, element);
          else optionRefs.current.delete(option.key);
        }}
        type="button"
        role="radio"
        aria-checked={checked}
        aria-disabled={isDisabled || undefined}
        aria-labelledby={`${base}-label`}
        aria-describedby={describedBy.length > 0 ? describedBy.join(" ") : undefined}
        tabIndex={option.key === stop ? 0 : -1}
        onClick={() => {
          if (!isDisabled) onChange(option.id);
        }}
        onKeyDown={(event) => handleKeyDown(event, option)}
        className={`relative flex flex-none snap-start flex-col rounded-2xl border-2 bg-paper p-1.5 text-left font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${TILE_WIDTH} ${
          checked ? "border-primary ring-[3px] ring-primary-soft" : "border-line"
        } ${isDisabled ? "cursor-not-allowed" : ""}`}
      >
        {option.avatar === undefined ? (
          <span aria-hidden="true" className="block aspect-[4/5] w-full flex-none rounded-xl bg-cream" />
        ) : (
          <SceneAvatar
            avatar={option.avatar}
            fallbackInitial={option.label.charAt(0).toUpperCase()}
            initialClassName="text-[32px]"
            className={`aspect-[4/5] w-full flex-none rounded-xl ${option.greyed ? "opacity-55 grayscale" : ""}`}
          />
        )}
        <span className="flex min-w-0 flex-col">
          <span id={`${base}-label`} title={option.label} className="mt-1.5 truncate text-[13px] font-bold text-ink">
            {option.label}
          </span>
          {option.subtitle !== null && (
            <span id={`${base}-subtitle`} title={option.subtitle} className="truncate text-[11px] text-ink-soft">
              {option.subtitle}
            </span>
          )}
          {option.tag && (
            <span id={`${base}-tag`} className={`mt-1 self-start px-1.5 py-px text-[10px] font-bold ${option.tag.className}`}>
              {option.tag.text}
            </span>
          )}
        </span>
        {checked && (
          <span
            aria-hidden="true"
            className="absolute right-2 top-2 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-primary text-[13px] font-extrabold text-on-primary"
          >
            ✓
          </span>
        )}
      </button>
    );
  }

  const toChooser = (option: Option) => ({
    key: option.key,
    id: option.id,
    label: option.label,
    avatar: option.avatar,
    disabled: disabled(option),
    greyed: option.greyed,
  });
  const chooserSections: ChooserSection[] = [
    { key: "default", label: "Ustawienie domyślne", options: defaults.map(toChooser) },
    { key: "mine", label: "Twoje sceny", options: mine.map(toChooser), createPath: atLimit ? undefined : createPath },
    ...byCategory.filter((c) => c.options.length > 0).map((c) => ({ ...c, options: c.options.map(toChooser) })),
  ];

  const note = options.find((option) => option.note !== null)?.note ?? null;
  const createLabel = (
    <>
      <span aria-hidden="true" className="mr-1">＋</span>
      Utwórz{" "}
      <span className="sr-only">własną scenę</span>
    </>
  );
  return (
    <section aria-labelledby={titleId} className="flex flex-col">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <h3 id={titleId} className="mr-auto flex min-w-0 items-center gap-2.5 font-serif text-[18px] font-extrabold text-ink">
          {titlePrefix}
          {title}
        </h3>
        <div className="flex flex-wrap gap-2">
          {editable && (
            <Link
              to={sceneEditPath(editable.id, returnTo, idPrefix)}
              className={`flex min-h-9 items-center rounded-full border-[1.5px] border-line bg-paper px-3 text-[13px] font-extrabold text-ink no-underline hover:border-line-strong ${FOCUS}`}
            >
              <span aria-hidden="true" className="mr-1">✏️</span>
              Edytuj{" "}
              <span className="sr-only">scenę {editable.name}</span>
            </Link>
          )}
          {atLimit ? (
            <button
              type="button"
              aria-disabled="true"
              aria-describedby={limitId}
              onClick={(event) => event.preventDefault()}
              className={`${CREATE} cursor-not-allowed opacity-50`}
            >
              {createLabel}
            </button>
          ) : (
            <Link to={createPath} className={`${CREATE} hover:border-primary`}>
              {createLabel}
            </Link>
          )}
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setChoosing(true)}
            className="min-h-9 rounded-full border-[1.5px] border-line bg-paper px-3 text-[13px] font-extrabold text-ink hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            Wszystkie sceny <span aria-hidden="true">›</span>
          </button>
        </div>
      </div>
      <p id={introId} className="mb-2 mt-1 text-[13px] text-ink-soft">
        {intro}
      </p>
      {atLimit && (
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl bg-gradient-to-br from-accent-soft to-primary-soft px-3.5 py-2.5 text-[13px] text-ink">
          <p id={limitId} className="min-w-0 flex-1 basis-52">
            {limitMessage(myScenes.length, maxScenes)}
          </p>
          {maxScenes > 0 && (
            <Link
              to={viewPath("scenes")}
              className={`inline-flex min-h-9 flex-none items-center rounded-full bg-paper px-3.5 font-extrabold text-primary-fg no-underline ${FOCUS}`}
            >
              Moje sceny
            </Link>
          )}
        </div>
      )}
      <div className="-mx-1 overflow-x-auto px-1 pt-1 pb-2 snap-x snap-mandatory">
        <div role="radiogroup" aria-labelledby={titleId} aria-describedby={introId} className="flex gap-2.5">
          {options.map(renderOption)}
        </div>
      </div>
      {note && (
        <p id={noteId} className="mt-2 text-[13px] text-ink-soft">
          {note}
        </p>
      )}
      {variant === "term" && value !== null && (
        <p className="mt-2.5 rounded-xl bg-primary-soft px-3 py-2 text-[13px] text-ink">
          Ten termin ma inną scenę niż grupa.
        </p>
      )}
      {choosing && (
        <SceneChooserDialog
          sections={chooserSections}
          value={valueKey}
          onPick={(id) => {
            revealKey.current = id ?? NULL_KEY;
            setLeadKey(id ?? NULL_KEY);
            onChange(id);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </section>
  );
}
