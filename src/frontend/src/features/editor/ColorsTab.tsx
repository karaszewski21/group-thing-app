import { useRef, type KeyboardEvent } from "react";
import type { OrganizerTheme } from "../../api/groups";
import { DEFAULT_THEME_VARS, type ThemeVars } from "../../theme/orgPalette";
import { PALETTE_PRESETS } from "../../theme/palettes";
import { DEFAULT_THEME, paletteSelection } from "./draft";
import { nextIndex } from "../../components/shared/rovingIndex";

interface Tile {
  key: string;
  label: string;
  vars: ThemeVars;
}

const TILES: Tile[] = [
  { key: "DEFAULT", label: "Mięta (domyślna)", vars: DEFAULT_THEME_VARS },
  ...PALETTE_PRESETS.map(({ key, label, vars }) => ({ key, label, vars })),
];

export const SECTION_LABEL = "text-xs font-extrabold tracking-wide text-ink-soft";

interface ColorsTabProps {
  theme: OrganizerTheme;
  onChange: (theme: OrganizerTheme) => void;
  /** Five smaller tiles a row, for the "Zmień design" sheet. */
  compact?: boolean;
}

/** The palette tiles; "Mięta (domyślna)" restores the default theme. A theme
 * saved with custom colors earlier checks no tile until a preset is picked. */
export function ColorsTab({ theme, onChange, compact = false }: ColorsTabProps) {
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selection = paletteSelection(theme);

  function themeFor(tile: Tile): OrganizerTheme {
    if (tile.key === "DEFAULT") return DEFAULT_THEME;
    return { palette_preset: tile.key, primary_color: tile.vars["--color-primary"], accent_color: tile.vars["--color-accent"] };
  }

  function select(tile: Tile) {
    if (tile.key !== selection) onChange(themeFor(tile));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextIndex(event.key, index, TILES.length);
    if (next === null) return;
    event.preventDefault();
    select(TILES[next]);
    tileRefs.current[next]?.focus();
  }

  return (
    <div className="flex flex-col font-sans">
      <p className={`${SECTION_LABEL} mb-2`}>Kolory</p>
      <div role="radiogroup" aria-label="Paleta kolorów" className={`grid gap-2 ${compact ? "grid-cols-5" : "grid-cols-4"}`}>
        {TILES.map((tile, index) => {
          const selected = tile.key === selection;
          // With no tile checked, the first one keeps the group reachable by Tab.
          const focusable = selected || (index === 0 && !TILES.some((t) => t.key === selection));
          return (
            <button
              key={tile.key}
              ref={(element) => {
                tileRefs.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={focusable ? 0 : -1}
              onClick={() => select(tile)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={`relative flex min-h-[44px] flex-col items-center gap-1.5 rounded-2xl border border-line bg-paper px-1 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${
                selected ? "ring-2 ring-ink" : ""
              }`}
            >
              <span
                aria-hidden="true"
                className={`rounded-full border border-line ${compact ? "h-[30px] w-[30px]" : "h-9 w-9"}`}
                style={{
                  background: `linear-gradient(90deg, ${tile.vars["--color-primary"]} 50%, ${tile.vars["--color-accent"]} 50%)`,
                }}
              />
              <span className={`text-center font-bold leading-tight text-ink ${compact ? "text-[10.5px]" : "text-[11.5px]"}`}>
                {tile.label}
              </span>
              {selected && (
                <span
                  aria-hidden="true"
                  className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[11px] font-extrabold text-on-ink"
                >
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
