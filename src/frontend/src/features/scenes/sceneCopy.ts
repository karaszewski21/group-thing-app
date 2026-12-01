// Scene copy shared by the app and `plugins/scenes`, which imports this file
// by relative path: keep it free of imports.

export const RESTORE_TITLE = "Przywrócić szablon?";
export const RESTORE_CONFIRM = "Przywróć szablon";

/** The template a restore keeps: a group its effective template, a term only
 * the one it pinned itself (without one, a restore takes it back to the
 * group's scene). */
export function restoreTemplateName(
  target: "group" | "term",
  ownTemplateId: string | null,
  templateName: string | null,
): string | null {
  if (target === "term" && ownTemplateId === null) return null;
  return templateName;
}

/** The restore confirm's body (R11.5): the group names its template or goes
 * back to a scene without one; a term stays on its own template, or goes
 * back to the group's scene without one. */
export function restoreBody(target: "group" | "term", templateName: string | null): string {
  if (target === "group") {
    return templateName
      ? `Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa i terminy bez własnej sceny wrócą do szablonu „${templateName}”.`
      : "Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa wróci do sceny bez szablonu.";
  }
  const outcome = templateName
    ? `Termin zostanie przy szablonie „${templateName}”.`
    : "Termin wróci do sceny grupy.";
  return `Usuniemy własny układ miejsc, własne tło i własny awatar sceny tego terminu. ${outcome}`;
}
