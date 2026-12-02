// The labels and ranges mirror `app/settings/service.py`, so the inline
// message is the one the server would send.
const MAX_FEATURED_ITEMS_LABEL = "Limit wyróżnionych rzeczy";
export const MAX_FEATURED_ITEMS_MAX = 20;
const MAX_USER_SCENES_LABEL = "Limit scen na użytkownika";
export const MAX_USER_SCENES_MAX = 100;

type ParsedLimit = { value: number; error: null } | { value: null; error: string };

function parseLimit(raw: string, label: string, max: number): ParsedLimit {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { value: null, error: `${label} musi być liczbą całkowitą ≥ 0.` };
  }
  const value = Number(trimmed);
  if (value > max) {
    return { value: null, error: `${label} musi być liczbą całkowitą ≤ ${max}.` };
  }
  return { value, error: null };
}

/** The limit typed in the form, or a Polish error for anything but a whole number 0–20. */
export function parseMaxFeaturedItems(raw: string): ParsedLimit {
  return parseLimit(raw, MAX_FEATURED_ITEMS_LABEL, MAX_FEATURED_ITEMS_MAX);
}

/** The per-user scene limit typed in the form, or a Polish error for anything but a whole number 0–100. */
export function parseMaxUserScenes(raw: string): ParsedLimit {
  return parseLimit(raw, MAX_USER_SCENES_LABEL, MAX_USER_SCENES_MAX);
}
