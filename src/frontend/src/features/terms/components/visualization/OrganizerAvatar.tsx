/** The organizer's initial in a primary disc, ringed like the mockup's
 * centre; it fills a wrapper the scene positions and takes its font size. */
export function OrganizerAvatar({ name }: { name: string }) {
  return (
    <div className="flex h-full w-full items-center justify-center rounded-full bg-primary font-serif font-extrabold text-on-primary shadow-[0_0_0_2px_var(--color-primary-soft),0_0_0_3.5px_var(--color-primary)]">
      {name ? name.slice(0, 1).toUpperCase() : "?"}
    </div>
  );
}
