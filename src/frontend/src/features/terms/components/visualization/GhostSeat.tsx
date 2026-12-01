/** A free seat — dashed, decorative only — filling a wrapper the scene
 * positions; `dark` scenes give it a light outline. */
export function GhostSeat({ dark = false }: { dark?: boolean }) {
  const tone = dark ? "border-white/75 bg-white/10" : "border-ink/45 bg-white/20";
  return (
    <span
      aria-hidden="true"
      data-ghost-seat
      className={`block h-full w-full rounded-full border-[1.5px] border-dashed ${tone}`}
    />
  );
}
