import { useState, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import type { SceneAvatarResponse } from "../../api/scenes";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { Link } from "../../routing/navigation";
import { SCENE_NEW_PATH } from "../../routing/paths";
import { foldCategoryText as foldText } from "../../utils/categoryTree";
import { SceneAvatar } from "./SceneAvatar";

export interface ChooserOption {
  key: string;
  id: string | null;
  label: string;
  /** `undefined` draws no image at all (a scene that cannot be shown). */
  avatar: SceneAvatarResponse | null | undefined;
  disabled: boolean;
  greyed: boolean;
}

export interface ChooserSection {
  key: string;
  label: string;
  options: ChooserOption[];
  /** Opens the section with the „＋ Utwórz własną scenę” tile. */
  withCreate?: boolean;
}

const stop = (event: SyntheticEvent) => event.stopPropagation();
const CHIP =
  "min-h-9 flex-none rounded-full border-[1.5px] px-3.5 text-[13px] font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const TILE = "relative flex flex-col rounded-2xl border-2 bg-paper p-1.5 text-left font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** „Wybierz scenę”: every scene in sections (the default, the user's own,
 * then the system categories), with a name search and category chips. A tap
 * marks a scene; „Wybierz” hands it to `onPick`. Portaled out of the host
 * form, whose events it must not trigger. */
export function SceneChooserDialog({
  sections,
  value,
  onPick,
  onClose,
}: {
  sections: ChooserSection[];
  /** The option key picked when the dialog opened. */
  value: string;
  onPick: (id: string | null) => void;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(value);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const folded = foldText(query.trim());

  const visible = sections
    .filter((section) => category === null || section.key === category)
    .map((section) => ({
      ...section,
      options: folded ? section.options.filter((o) => foldText(o.label).includes(folded)) : section.options,
    }))
    .filter((section) => section.options.length > 0 || (section.withCreate && !folded));
  const picked = sections.flatMap((s) => s.options).find((o) => o.key === pending) ?? null;

  return (
    <span className="contents" onClick={stop} onKeyDown={stop}>
      {createPortal(
        <ModalSheet title="Wybierz scenę" size="wide" onClose={onClose}>
          <div className="shrink-0 border-b border-line px-5 pt-3 pb-3">
            <input
              type="search"
              aria-label="Szukaj sceny"
              placeholder="Szukaj sceny"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              className="min-h-11 w-full rounded-xl border-[1.5px] border-line bg-cream px-3.5 text-[15px] text-ink"
            />
            <div role="group" aria-label="Kategorie" className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {[{ key: null, label: "Wszystkie" }, ...sections.map((s) => ({ key: s.key, label: s.label }))].map((chip) => {
                const on = chip.key === category;
                return (
                  <button
                    key={chip.key ?? "all"}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setCategory(chip.key)}
                    className={`${CHIP} ${on ? "border-ink bg-ink text-white" : "border-line bg-paper text-ink hover:border-line-strong"}`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            {visible.length === 0 && <p className="mt-6 text-center text-sm text-ink-soft">Brak scen o tej nazwie.</p>}
            {visible.map((section) => (
              <section key={section.key} aria-labelledby={`scene-chooser-${section.key}`} className="mt-5">
                <h4
                  id={`scene-chooser-${section.key}`}
                  className="mb-2.5 text-xs font-extrabold tracking-widest text-ink-soft uppercase"
                >
                  {section.label} <span className="font-semibold tracking-normal">· {section.options.length}</span>
                </h4>
                <ul className="grid grid-cols-3 gap-2.5 min-[640px]:grid-cols-4 min-[900px]:grid-cols-5">
                  {section.withCreate && !folded && (
                    <li>
                      <Link
                        to={SCENE_NEW_PATH}
                        className={`${TILE} w-full border-dashed border-line-strong bg-cream text-primary-fg no-underline`}
                      >
                        <span aria-hidden="true" className="flex aspect-[4/5] w-full items-center justify-center text-[32px]">
                          ＋
                        </span>
                        <span className="mt-1.5 text-[12.5px] leading-tight font-extrabold">Utwórz własną scenę</span>
                      </Link>
                    </li>
                  )}
                  {section.options.map((option) => {
                    const on = option.key === pending;
                    return (
                      <li key={option.key}>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-disabled={option.disabled || undefined}
                          onClick={() => {
                            if (!option.disabled) setPending(option.key);
                          }}
                          className={`${TILE} w-full ${on ? "border-primary ring-[3px] ring-primary-soft" : "border-line"} ${
                            option.disabled ? "cursor-not-allowed" : ""
                          }`}
                        >
                          {option.avatar === undefined ? (
                            <span aria-hidden="true" className="block aspect-[4/5] w-full rounded-xl bg-cream" />
                          ) : (
                            <SceneAvatar
                              avatar={option.avatar}
                              fallbackInitial={option.label.charAt(0).toUpperCase()}
                              initialClassName="text-[28px]"
                              className={`aspect-[4/5] w-full rounded-xl ${option.greyed ? "opacity-55 grayscale" : ""}`}
                            />
                          )}
                          <span title={option.label} className="mt-1.5 truncate text-[12.5px] leading-tight font-bold text-ink">
                            {option.label}
                          </span>
                          {on && (
                            <span
                              aria-hidden="true"
                              className="absolute top-2 right-2 flex size-5.5 items-center justify-center rounded-full bg-primary text-[12px] font-extrabold text-on-primary"
                            >
                              ✓
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-3 border-t border-line px-5 py-3.5">
            <p className="min-w-0 flex-1 truncate text-[13.5px] text-ink-soft">
              Wybrana: <strong className="text-ink">{picked?.label ?? "—"}</strong>
            </p>
            <button
              type="button"
              onClick={() => {
                if (picked) onPick(picked.id);
                onClose();
              }}
              className="min-h-12 rounded-full bg-primary px-6 text-[15px] font-extrabold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              Wybierz
            </button>
          </div>
        </ModalSheet>,
        document.body,
      )}
    </span>
  );
}
