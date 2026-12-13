/** A row of pill toggles filtering an admin list; exactly one is pressed.
 * Scrolls sideways on a phone instead of wrapping. */
export function AdminFilterChips<K extends string>({
  label,
  options,
  value,
  onChange,
  firstRef,
}: {
  label: string;
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  /** Ref of the first chip, for moving focus back after a row leaves the list. */
  firstRef?: (key: K) => React.Ref<HTMLButtonElement> | undefined;
}) {
  return (
    <div role="group" aria-label={label} className="-mx-3.5 flex gap-2 overflow-x-auto px-3.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      {options.map((option) => {
        const on = option.key === value;
        return (
          <button
            key={option.key}
            ref={firstRef?.(option.key)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.key)}
            className={`min-h-10 flex-none rounded-full px-3.5 text-sm font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${
              on ? "bg-ink text-paper" : "border-[1.5px] border-line bg-paper text-ink hover:border-line-strong"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
