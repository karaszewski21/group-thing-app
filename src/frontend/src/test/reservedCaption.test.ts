import { describe, expect, it } from "vitest";
import { reservedCaption } from "../features/wanted/reservedCaption";
import { makeWantSimilar } from "./fixtures/wants";

const RESERVED = { mode: "GIFT", points_price: null, condition: "GOOD", thumb_url: null, reserved: true, reserved_until: null, pending_proposals: 0, proposed_by_me: false } as const;

describe("reservedCaption", () => {
  it.each([
    ["reserved by me", makeWantSimilar({ meta: RESERVED, reserved_by_me: true, proposed_by_me: true }), "Zarezerwowane przez Ciebie"],
    ["proposed by me (the pill says it, not the caption)", makeWantSimilar({ proposed_by_me: true }), undefined],
    ["reserved by someone else", makeWantSimilar({ meta: RESERVED }), "Zarezerwowane"],
    ["free", makeWantSimilar(), undefined],
  ])("%s", (_, item, expected) => {
    expect(reservedCaption(item)).toBe(expected);
  });
});
