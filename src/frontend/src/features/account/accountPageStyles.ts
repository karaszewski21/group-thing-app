/** Shared classes of Konto and its sub-pages (/places, /family, /items/reserved, /wanted, /settings). */
export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
export const ACCOUNT_PRIMARY_BUTTON = `inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full bg-primary px-[22px] text-[15px] font-extrabold text-on-primary hover:brightness-95 ${FOCUS_RING}`;
export const ACCOUNT_GHOST_BUTTON = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-line bg-paper px-4 text-sm font-extrabold text-ink hover:bg-cream disabled:opacity-60 ${FOCUS_RING}`;
export const ACCOUNT_ICON_BUTTON = `flex h-11 w-11 flex-none items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-cream hover:text-ink disabled:opacity-60 ${FOCUS_RING}`;
export const ACCOUNT_SECTION_HEADING = "text-[13px] font-extrabold tracking-[.12em] text-ink-soft uppercase";
export const ACCOUNT_SECTION_LABEL = `mx-1 mt-1.5 mb-2 ${ACCOUNT_SECTION_HEADING}`;
/** The section label of the Konto main page. */
export const ACCOUNT_MAIN_SECTION_LABEL = `mb-2.5 ${ACCOUNT_SECTION_HEADING}`;
