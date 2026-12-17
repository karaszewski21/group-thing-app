/** Shared classes of the document pages (/privacy, /pomoc, /regulamin, /cookies). */
export const PAGE = "mx-auto flex w-full max-w-130 flex-col gap-3.5 px-4.5 pt-4 pb-8 font-sans text-ink";
export const TITLE = "m-0 font-serif text-[28px] font-extrabold text-ink";
export const LEAD = "mt-1 text-[14px] text-ink-soft";
export const CARD = "rounded-[22px] border border-line bg-paper p-5";
/** A card that a table of contents jumps to: the margin keeps its heading below the sticky header. */
export const ANCHOR_CARD = `${CARD} scroll-mt-20`;
export const HEADING = "m-0 text-lg font-extrabold text-ink";
export const TEXT = "mt-1.5 text-[14px] leading-relaxed text-ink";
export const LIST = "mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-relaxed text-ink";
export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
export const TEXT_LINK = `rounded font-extrabold text-primary-fg underline ${FOCUS_RING}`;
