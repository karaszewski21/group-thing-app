// Scene geometry shared by the app and `plugins/scenes`, which imports this
// file by relative path: keep it free of imports.

/** `[x, y]` on the 160 × 200 stage, (0, 0) at the top left. */
export type ScenePoint = [number, number];

/** A template's seats: `seats` in fill order, `total − rest` long. */
export interface SceneLayout {
  total: number;
  rest: number;
  /** The avatar radius in scene units. */
  seat_size: number;
  organizer: ScenePoint;
  rest_point: ScenePoint;
  seats: ScenePoint[];
}

/** Background framing; `null` on a template means `{zoom: 1, x: 0, y: 0}`. */
export interface BackgroundFit {
  zoom: number;
  x: number;
  y: number;
}

/** The template categories in their enum order, with the Polish labels. */
export const SCENE_CATEGORY_LABELS = [
  ["MARKET", "Wymiany i bazarki"],
  ["KIDS", "Dzieci i rodzina"],
  ["WORKSHOP", "Warsztaty i hobby"],
  ["CULTURE", "Kultura"],
  ["GAMES", "Gry i zabawa"],
  ["HOME", "U kogoś w domu"],
  ["NEIGHBOURS", "Sąsiedzi i osiedle"],
  ["SPORT", "Sport"],
  ["HOLIDAYS", "Święta"],
] as const;

export type SceneCategory = (typeof SCENE_CATEGORY_LABELS)[number][0];

export const SCENE_WIDTH = 160;
export const SCENE_HEIGHT = 200;
export const MIN_TOTAL = 1;
export const MAX_TOTAL = 100;
export const SEAT_SIZE_MIN = 2;
export const SEAT_SIZE_MAX = 8;
export const POINT_X_RANGE = { min: 4, max: 156 } as const;
export const POINT_Y_RANGE = { min: 4, max: 196 } as const;
export const ZOOM_RANGE = { min: 1, max: 2.5 } as const;
export const OFFSET_RANGE = { min: -1, max: 1 } as const;
/** Where `addSlot` may put a new seat. */
export const SEAT_GRID = { step: 8, xMin: 12, xMax: 148, yMin: 12, yMax: 188 } as const;
/** Points closer than this many `seat_size`s overlap. */
export const OVERLAP_FACTOR = 1.9;

const NO_FIT: BackgroundFit = { zoom: 1, x: 0, y: 0 };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function distance(a: ScenePoint, b: ScenePoint): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export interface SeatableFamily {
  /** The viewer's own sign-up. */
  isViewer?: boolean;
  sharesItem?: boolean;
  bringsItem?: boolean;
}

export interface SeatedFamilies<T> {
  /** The families on the stage, `seated[i]` on `seats[i]`. */
  seated: T[];
  /** Free seats drawn as ghosts. */
  ghosts: number;
  /** Families beyond the seats, shown as "+N" on the rest point. */
  rest: number;
}

/** Seats the viewer first, then families sharing or bringing an item, then
 * the rest in sign-up order. */
export function seatFamilies<T extends SeatableFamily>(families: readonly T[], seatCount: number): SeatedFamilies<T> {
  const rank = (f: T) => (f.isViewer ? 0 : f.sharesItem || f.bringsItem ? 1 : 2);
  const ordered = families
    .map((family, index) => ({ family, index }))
    .sort((a, b) => rank(a.family) - rank(b.family) || a.index - b.index)
    .map(({ family }) => family);
  return {
    seated: ordered.slice(0, seatCount),
    ghosts: Math.max(0, seatCount - families.length),
    rest: Math.max(0, families.length - seatCount),
  };
}

export interface ImageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** An image of the given natural size scaled to cover the stage, times
 * `zoom`, shifted by `x`/`y` (−1…1) across its overflow; in scene units. */
export function imageBox(naturalWidth: number, naturalHeight: number, fit: BackgroundFit | null): ImageBox {
  const { zoom, x, y } = fit ?? NO_FIT;
  const scale = Math.max(SCENE_WIDTH / naturalWidth, SCENE_HEIGHT / naturalHeight) * zoom;
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  return {
    x: SCENE_WIDTH / 2 - width / 2 + (x * (width - SCENE_WIDTH)) / 2,
    y: SCENE_HEIGHT / 2 - height / 2 + (y * (height - SCENE_HEIGHT)) / 2,
    width,
    height,
  };
}

export interface PercentBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** `imageBox` as percentages of any 4:5 frame. */
export function boxToPercent(box: ImageBox): PercentBox {
  return {
    left: (box.x / SCENE_WIDTH) * 100,
    top: (box.y / SCENE_HEIGHT) * 100,
    width: (box.width / SCENE_WIDTH) * 100,
    height: (box.height / SCENE_HEIGHT) * 100,
  };
}

/** The `SEAT_GRID` point farthest from every seat, the organizer and the rest point. */
export function nextSlot(layout: SceneLayout): ScenePoint {
  const taken = [...layout.seats, layout.organizer, layout.rest_point];
  let best: ScenePoint = [SCENE_WIDTH / 2, SCENE_HEIGHT / 2];
  let bestDistance = -1;
  for (let x = SEAT_GRID.xMin; x <= SEAT_GRID.xMax; x += SEAT_GRID.step) {
    for (let y = SEAT_GRID.yMin; y <= SEAT_GRID.yMax; y += SEAT_GRID.step) {
      const nearest = Math.min(...taken.map((p) => distance(p, [x, y])));
      if (nearest > bestDistance) {
        bestDistance = nearest;
        best = [x, y];
      }
    }
  }
  return best;
}

/** Takes one person from the rest onto a new seat at `nextSlot`; unchanged
 * when the rest is already 0. */
export function addSlot(layout: SceneLayout): SceneLayout {
  if (layout.rest === 0) return layout;
  return { ...layout, rest: layout.rest - 1, seats: [...layout.seats, nextSlot(layout)] };
}

/** Moves one seat's person to the rest; the last seat cannot be removed. */
export function removeSeat(layout: SceneLayout, index: number): SceneLayout {
  if (layout.seats.length <= 1 || index < 0 || index >= layout.seats.length) return layout;
  return { ...layout, rest: layout.rest + 1, seats: layout.seats.filter((_, i) => i !== index) };
}

/** A larger total raises the rest; a smaller one lowers the rest first, then
 * drops seats from the end. */
export function setTotal(layout: SceneLayout, total: number): SceneLayout {
  const next = clamp(Math.round(total), MIN_TOTAL, MAX_TOTAL);
  if (next >= layout.total) return { ...layout, total: next, rest: layout.rest + next - layout.total };
  const drop = layout.total - next;
  const fromRest = Math.min(layout.rest, drop);
  const seats = layout.seats.slice(0, layout.seats.length - (drop - fromRest));
  return { ...layout, total: next, rest: layout.rest - fromRest, seats };
}

/** Splits the same total differently: seats are added at `nextSlot` or dropped from the end. */
export function setRest(layout: SceneLayout, rest: number): SceneLayout {
  const target = clamp(Math.round(rest), 0, layout.total - 1);
  let next = layout;
  while (next.rest > target) next = addSlot(next);
  if (target > next.rest) {
    next = { ...next, rest: target, seats: next.seats.slice(0, layout.total - target) };
  }
  return next;
}

/** Moves a point, kept on the stage and rounded to 0.1. */
export function moveBy(point: ScenePoint, dx: number, dy: number): ScenePoint {
  return [
    roundTenth(clamp(point[0] + dx, POINT_X_RANGE.min, POINT_X_RANGE.max)),
    roundTenth(clamp(point[1] + dy, POINT_Y_RANGE.min, POINT_Y_RANGE.max)),
  ];
}

/** Pairs of points closer than `OVERLAP_FACTOR × seat_size`, named by seat
 * number (from 1), "organizator" or "reszta". */
export function overlaps(layout: SceneLayout): [string, string][] {
  const named: [ScenePoint, string][] = [
    ...layout.seats.map((p, i): [ScenePoint, string] => [p, String(i + 1)]),
    [layout.organizer, "organizator"],
    [layout.rest_point, "reszta"],
  ];
  const limit = layout.seat_size * OVERLAP_FACTOR;
  const pairs: [string, string][] = [];
  for (let i = 0; i < named.length; i++) {
    for (let j = i + 1; j < named.length; j++) {
      if (distance(named[i][0], named[j][0]) < limit) pairs.push([named[i][1], named[j][1]]);
    }
  }
  return pairs;
}

const DEFAULT_SEATS = 12;
const DEFAULT_RING = { cx: 80, cy: 112, r: 52 } as const;

/** A new template's start: 12 seats in a ring, the organizer above it and the
 * rest point at the bottom right. */
export function defaultLayout(): SceneLayout {
  const seats = Array.from({ length: DEFAULT_SEATS }, (_, i): ScenePoint => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / DEFAULT_SEATS;
    return [
      roundTenth(DEFAULT_RING.cx + DEFAULT_RING.r * Math.cos(angle)),
      roundTenth(DEFAULT_RING.cy + DEFAULT_RING.r * Math.sin(angle)),
    ];
  });
  return { total: DEFAULT_SEATS, rest: 0, seat_size: 6, organizer: [80, 34], rest_point: [140, 184], seats };
}

/** The even arrangements offered by „Ułóż równo”. */
export type SeatArrangement = "circle" | "semicircle" | "rows";

const ROW_MAX = 6;
const ROW_X = { min: 24, max: 136 } as const;
const ROW_Y = { first: 100, last: 176 } as const;

/** The same seats, in fill order, set out evenly below the organizer: a ring,
 * an arc opening towards the organizer, or rows of up to six. Points stay on
 * the stage and are rounded like `moveBy`. */
export function arrangeSeats(layout: SceneLayout, arrangement: SeatArrangement): SceneLayout {
  const n = layout.seats.length;
  const place = (x: number, y: number): ScenePoint => moveBy([x, y], 0, 0);
  let seats: ScenePoint[];
  if (arrangement === "circle") {
    seats = Array.from({ length: n }, (_, i) => {
      if (n === 1) return place(DEFAULT_RING.cx, DEFAULT_RING.cy);
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
      return place(DEFAULT_RING.cx + DEFAULT_RING.r * Math.cos(angle), DEFAULT_RING.cy + DEFAULT_RING.r * Math.sin(angle));
    });
  } else if (arrangement === "semicircle") {
    seats = Array.from({ length: n }, (_, i) => {
      const angle = n === 1 ? Math.PI / 2 : Math.PI - (Math.PI * i) / (n - 1);
      return place(80 + 60 * Math.cos(angle), 92 + 70 * Math.sin(angle));
    });
  } else {
    const rows = Math.ceil(n / ROW_MAX);
    const perRow = Math.ceil(n / rows);
    const rowStep = rows === 1 ? 0 : Math.min(28, (ROW_Y.last - ROW_Y.first) / (rows - 1));
    seats = Array.from({ length: n }, (_, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, n - row * perRow);
      const column = i - row * perRow;
      const x = inRow === 1 ? 80 : ROW_X.min + ((ROW_X.max - ROW_X.min) * column) / (inRow - 1);
      return place(x, ROW_Y.first + row * rowStep);
    });
  }
  return { ...layout, seats };
}

/** "1 miejsce", "2 miejsca", "22 miejsca", "5 miejsc", "12 miejsc". */
export function seatCountLabel(n: number): string {
  const tens = n % 100;
  const units = n % 10;
  if (n === 1) return "1 miejsce";
  if (units >= 2 && units <= 4 && (tens < 12 || tens > 14)) return `${n} miejsca`;
  return `${n} miejsc`;
}
