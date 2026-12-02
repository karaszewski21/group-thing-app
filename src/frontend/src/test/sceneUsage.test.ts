import { describe, expect, it } from "vitest";
import { deleteConfirmBody, limitMessage, sceneUsageLabel } from "../features/scenes/sceneUsage";

describe("sceneUsage", () => {
  it.each<[number, number, string]>([
    [2, 1, "Używana: 2 grupy, 1 termin"],
    [1, 0, "Używana: 1 grupa"],
    [5, 0, "Używana: 5 grup"],
    [0, 2, "Używana: 2 terminy"],
    [0, 5, "Używana: 5 terminów"],
    [12, 22, "Używana: 12 grup, 22 terminy"],
    [0, 0, "Nieużywana"],
  ])("labels %i groups and %i terms", (groups, terms, label) => {
    expect(sceneUsageLabel({ groups, terms })).toBe(label);
  });

  it.each<[number, number, string]>([
    [
      1,
      1,
      "Scena „Plac” jest używana w 1 grupie i 1 terminie. Po usunięciu pokażą one scenę grupy albo scenę domyślną.",
    ],
    [
      2,
      5,
      "Scena „Plac” jest używana w 2 grupach i 5 terminach. Po usunięciu pokażą one scenę grupy albo scenę domyślną.",
    ],
    [5, 0, "Scena „Plac” jest używana w 5 grupach. Po usunięciu pokażą one scenę grupy albo scenę domyślną."],
    [0, 1, "Scena „Plac” jest używana w 1 terminie. Po usunięciu pokażą one scenę grupy albo scenę domyślną."],
    [0, 0, "Scena „Plac” nie jest nigdzie używana. Usunięcie jest nieodwracalne."],
  ])("confirms deleting a scene used in %i groups and %i terms", (groups, terms, body) => {
    expect(deleteConfirmBody("Plac", { groups, terms })).toBe(body);
  });

  it.each<[number, number, string]>([
    [1, 1, "Masz już 1 scenę — to limit. Usuń nieużywaną scenę, żeby dodać nową."],
    [2, 2, "Masz już 2 sceny — to limit. Usuń nieużywaną scenę, żeby dodać nową."],
    [5, 3, "Masz już 5 scen — to limit. Usuń nieużywaną scenę, żeby dodać nową."],
    [0, 0, "Dodawanie własnych scen jest wyłączone."],
    [4, 0, "Dodawanie własnych scen jest wyłączone."],
  ])("explains the limit with %i scenes of %i", (count, max, message) => {
    expect(limitMessage(count, max)).toBe(message);
  });
});
