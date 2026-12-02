import type { SceneUsage } from "../../api/scenes";
import { pluralPl } from "../../utils/plural";

/** The usage tag of an own scene: „Używana: 2 grupy, 1 termin” (a zero
 * part left out) or „Nieużywana”. */
export function sceneUsageLabel(usage: SceneUsage): string {
  const parts: string[] = [];
  if (usage.groups > 0) parts.push(`${usage.groups} ${pluralPl(usage.groups, "grupa", "grupy", "grup")}`);
  if (usage.terms > 0) parts.push(`${usage.terms} ${pluralPl(usage.terms, "termin", "terminy", "terminów")}`);
  return parts.length === 0 ? "Nieużywana" : `Używana: ${parts.join(", ")}`;
}

/** The body of the „Usunąć scenę?” confirmation, naming where the scene is used. */
export function deleteConfirmBody(name: string, usage: SceneUsage): string {
  const places: string[] = [];
  if (usage.groups > 0) places.push(`${usage.groups} ${pluralPl(usage.groups, "grupie", "grupach", "grupach")}`);
  if (usage.terms > 0) places.push(`${usage.terms} ${pluralPl(usage.terms, "terminie", "terminach", "terminach")}`);
  if (places.length === 0) return `Scena „${name}” nie jest nigdzie używana. Usunięcie jest nieodwracalne.`;
  return `Scena „${name}” jest używana w ${places.join(" i ")}. Po usunięciu pokażą one scenę grupy albo scenę domyślną.`;
}

/** Why no new scene can be added: creation is off (`max` 0) or the caller
 * already has `count` scenes. Same texts as the server's 409, mirrors
 * src/backend/app/scenes/service.py::limit_message. */
export function limitMessage(count: number, max: number): string {
  if (max === 0) return "Dodawanie własnych scen jest wyłączone.";
  return `Masz już ${count} ${pluralPl(count, "scenę", "sceny", "scen")} — to limit. Usuń nieużywaną scenę, żeby dodać nową.`;
}
