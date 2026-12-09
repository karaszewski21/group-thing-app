import { describe, expect, it } from "vitest";
import { groupLimitHint } from "../features/groups/groupLimit";

describe("groupLimitHint", () => {
  it.each([
    [1, 1, "USER", "Użytkownik", "Masz już 1 z 1 grupy — to limit planu Użytkownik.", "upgrade"],
    [3, 3, "USER", "Użytkownik", "Masz już 3 z 3 grup — to limit planu Użytkownik.", "upgrade"],
    [
      22,
      22,
      "ORGANIZATION_BASIC",
      "Organizacja Basic",
      "Masz już 22 z 22 grup — to limit planu Organizacja Basic.",
      "Usuń grupę, aby dodać nową.",
    ],
    [2, 0, "USER", "Użytkownik", "Zakładanie grup jest wyłączone w planie Użytkownik.", null],
    [0, 0, "ORGANIZATION_BASIC", "Organizacja Basic", "Zakładanie grup jest wyłączone w planie Organizacja Basic.", null],
  ] as const)("%i of %i on %s", (count, max, plan, name, message, tail) => {
    expect(groupLimitHint(count, max, plan, name)).toEqual({ message, tail });
  });
});
