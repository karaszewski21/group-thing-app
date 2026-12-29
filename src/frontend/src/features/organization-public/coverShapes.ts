import type { PageLayoutKey } from "../../api/organizations";
import type { CoverShape } from "../owner-page/ownerPageEditing";

// The wide-screen proportions of the three banners in `blocks/HeroBlock.tsx`.
const CLASSIC: CoverShape = { label: "Klasyczny", ratio: 366 / 230 };
const LINKS: CoverShape = { label: "Wizytówka", ratio: 390 / 170 };
const COMPACT: CoverShape = { label: "Spotkania i Rzeczy", ratio: 366 / 120 };

const SHAPE_OF: Record<PageLayoutKey, CoverShape> = {
  CLASSIC,
  LINKS,
  SCHEDULE: COMPACT,
  EXCHANGE: COMPACT,
};

/** Every banner shape, the given layout's first. */
export function coverShapesFor(layout: PageLayoutKey): CoverShape[] {
  const current = SHAPE_OF[layout];
  return [current, ...[CLASSIC, LINKS, COMPACT].filter((shape) => shape !== current)];
}
