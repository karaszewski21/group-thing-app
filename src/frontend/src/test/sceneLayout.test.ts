import { describe, expect, it } from "vitest";
import {
  addSlot,
  arrangeSeats,
  defaultLayout,
  POINT_X_RANGE,
  POINT_Y_RANGE,
  boxToPercent,
  SCENE_CATEGORY_LABELS,
  imageBox,
  overlaps,
  seatCountLabel,
  seatFamilies,
  setRest,
  setTotal,
  type SceneLayout,
} from "../features/scenes/sceneLayout";

interface Family {
  id: string;
  isViewer?: boolean;
  sharesItem?: boolean;
  bringsItem?: boolean;
}

const FAMILIES: Family[] = [
  { id: "a" },
  { id: "b", bringsItem: true },
  { id: "c" },
  { id: "viewer", isViewer: true },
  { id: "d", sharesItem: true },
];

function layout(overrides: Partial<SceneLayout> = {}): SceneLayout {
  return {
    total: 5,
    rest: 2,
    seat_size: 4,
    organizer: [80, 20],
    rest_point: [140, 180],
    seats: [
      [40, 100],
      [80, 100],
      [120, 100],
    ],
    ...overrides,
  };
}

describe("sceneLayout", () => {
  it.each([
    { seatCount: 10, seated: ["viewer", "b", "d", "a", "c"], ghosts: 5, rest: 0 },
    { seatCount: 5, seated: ["viewer", "b", "d", "a", "c"], ghosts: 0, rest: 0 },
    { seatCount: 3, seated: ["viewer", "b", "d"], ghosts: 0, rest: 2 },
    { seatCount: 1, seated: ["viewer"], ghosts: 0, rest: 4 },
  ])("seatFamilies seats the viewer, then the markers, then sign-up order for $seatCount seats", (row) => {
    const result = seatFamilies(FAMILIES, row.seatCount);
    expect(result.seated.map((f) => f.id)).toEqual(row.seated);
    expect(result.ghosts).toBe(row.ghosts);
    expect(result.rest).toBe(row.rest);
  });

  it.each([
    { name: "raises the rest when the total grows", total: 8, expected: { total: 8, rest: 5, seats: 3 } },
    { name: "lowers the rest first when the total shrinks", total: 4, expected: { total: 4, rest: 1, seats: 3 } },
    { name: "drops seats from the end once the rest is 0", total: 2, expected: { total: 2, rest: 0, seats: 2 } },
    { name: "clamps the total to 1", total: 0, expected: { total: 1, rest: 0, seats: 1 } },
  ])("setTotal $name", ({ total, expected }) => {
    const next = setTotal(layout(), total);
    expect({ total: next.total, rest: next.rest, seats: next.seats.length }).toEqual(expected);
    expect(next.seats).toEqual(layout().seats.slice(0, expected.seats));
  });

  it.each([
    { rest: 0, seats: 5 },
    { rest: 4, seats: 1 },
    { rest: 9, seats: 1 },
  ])("setRest $rest keeps the total and leaves $seats seats", ({ rest, seats }) => {
    const next = setRest(layout(), rest);
    expect(next.total).toBe(5);
    expect(next.seats).toHaveLength(seats);
    expect(next.rest + next.seats.length).toBe(5);
  });

  it("addSlot puts the new seat on the grid point farthest from every point", () => {
    const crowded = layout({
      total: 2,
      rest: 1,
      seats: [[12, 12]],
      organizer: [148, 12],
      rest_point: [12, 188],
    });
    const next = addSlot(crowded);
    expect(next.seats.at(-1)).toEqual([148, 156]);
    expect(next.rest).toBe(0);
    expect(addSlot(next)).toBe(next);
  });

  it("overlaps lists the points closer than 1.9 × seat_size", () => {
    expect(overlaps(layout())).toEqual([]);
    const crowded = layout({
      seats: [
        [40, 100],
        [45, 100],
        [120, 100],
      ],
      organizer: [120, 106],
    });
    expect(overlaps(crowded)).toEqual([
      ["1", "2"],
      ["3", "organizator"],
    ]);
  });

  it.each([
    { name: "a centred square", fit: null, box: { x: -20, y: 0, width: 200, height: 200 } },
    { name: "a square pushed right", fit: { zoom: 1, x: 1, y: 0 }, box: { x: 0, y: 0, width: 200, height: 200 } },
    { name: "a zoomed square", fit: { zoom: 2, x: 0, y: -1 }, box: { x: -120, y: -200, width: 400, height: 400 } },
  ])("imageBox covers the 160 × 200 stage for $name", ({ fit, box }) => {
    expect(imageBox(1000, 1000, fit)).toEqual(box);
  });

  it("boxToPercent converts scene units for any 4:5 frame", () => {
    expect(boxToPercent({ x: -20, y: 0, width: 200, height: 200 })).toEqual({
      left: -12.5,
      top: 0,
      width: 125,
      height: 100,
    });
  });

  it.each([
    [1, "1 miejsce"],
    [2, "2 miejsca"],
    [5, "5 miejsc"],
    [12, "12 miejsc"],
    [22, "22 miejsca"],
    [25, "25 miejsc"],
  ])("seatCountLabel(%i) is „%s”", (n, label) => {
    expect(seatCountLabel(n)).toBe(label);
  });
});

describe("SCENE_CATEGORY_LABELS", () => {
  it("lists the nine categories in the enum order with their Polish labels", () => {
    expect(SCENE_CATEGORY_LABELS).toEqual([
      ["MARKET", "Wymiany i bazarki"],
      ["KIDS", "Dzieci i rodzina"],
      ["WORKSHOP", "Warsztaty i hobby"],
      ["CULTURE", "Kultura"],
      ["GAMES", "Gry i zabawa"],
      ["HOME", "U kogoś w domu"],
      ["NEIGHBOURS", "Sąsiedzi i osiedle"],
      ["SPORT", "Sport"],
      ["HOLIDAYS", "Święta"],
    ]);
  });
});

describe("arrangeSeats", () => {
  const onStage = ([x, y]: [number, number]) =>
    x >= POINT_X_RANGE.min && x <= POINT_X_RANGE.max && y >= POINT_Y_RANGE.min && y <= POINT_Y_RANGE.max;

  it.each(["circle", "semicircle", "rows"] as const)("%s keeps the count, the rest and the organizer, inside the stage", (arrangement) => {
    for (const count of [1, 2, 7, 12, 20]) {
      const start = defaultLayout();
      const base = { ...start, total: count + 3, rest: 3, seats: start.seats.slice(0, 1).concat(Array(count - 1).fill([80, 100])) };
      const next = arrangeSeats(base, arrangement);
      expect(next.seats).toHaveLength(count);
      expect(next.rest).toBe(3);
      expect(next.organizer).toEqual(base.organizer);
      expect(next.seats.every(onStage)).toBe(true);
      if (count > 1) expect(new Set(next.seats.map((p) => p.join(","))).size).toBe(count);
    }
  });

  it("puts rows of up to six seats below the organizer", () => {
    const start = defaultLayout();
    const rows = arrangeSeats(start, "rows").seats;
    expect(new Set(rows.map((p) => p[1])).size).toBe(2);
    expect(rows.every((p) => p[1] > start.organizer[1])).toBe(true);
  });
});
