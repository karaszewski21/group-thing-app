import { describe, expect, it } from "vitest";
import type { GroupStatsResponse } from "../api/groups";
import {
  resolveGroupStatsView,
  type GroupStatsData,
  type GroupStatsView,
} from "../features/groups/groupStatsViewState";

const GROUP = { id: "g-1", name: "Wymiana na Żoliborzu" };

const DISABLED: GroupStatsResponse = {
  enabled: false,
  group: null,
  computed_at: null,
  terms: null,
  last_90_days: null,
  all_time: null,
  sources_90d: null,
};

const NOT_COMPUTED: GroupStatsResponse = { ...DISABLED, enabled: true, group: GROUP };

const LAST_90 = { views: 820, visits: 600, rsvps: 88, attended: 61, returning_attendees: 19, handovers: 40 };

const COMPUTED: GroupStatsResponse = {
  enabled: true,
  group: GROUP,
  computed_at: "2026-12-14T01:15:00",
  terms: [],
  last_90_days: LAST_90,
  all_time: { views: 900, rsvps: 100, attended: 70, handovers: 45 },
  sources_90d: null,
};

function input(overrides: Partial<GroupStatsData>): GroupStatsData {
  return { data: null, denied: false, notFound: false, error: null, ...overrides };
}

describe("resolveGroupStatsView", () => {
  it.each<[string, GroupStatsData, GroupStatsView]>([
    ["first load", input({}), { kind: "loading" }],
    ["unknown group", input({ notFound: true, error: "Nie znaleziono grupy." }), { kind: "notFound" }],
    [
      "not a leader",
      input({ denied: true, error: "Statystyki widzi tylko prowadzący grupę." }),
      { kind: "forbidden", message: "Statystyki widzi tylko prowadzący grupę." },
    ],
    ["first load failed", input({ error: "Błąd serwera" }), { kind: "error", message: "Błąd serwera" }],
    ["analytics off", input({ data: DISABLED }), { kind: "disabled" }],
    ["not computed yet", input({ data: NOT_COMPUTED }), { kind: "empty", group: GROUP }],
    [
      "computed",
      input({ data: COMPUTED }),
      {
        kind: "data",
        report: { group: GROUP, terms: [], last_90_days: LAST_90, sources: [] },
      },
    ],
    [
      "loaded numbers win over a failed refresh",
      input({ data: COMPUTED, error: "Błąd serwera" }),
      {
        kind: "data",
        report: { group: GROUP, terms: [], last_90_days: LAST_90, sources: [] },
      },
    ],
  ])("%s", (_label, data, expected) => {
    expect(resolveGroupStatsView(data)).toEqual(expected);
  });
});
