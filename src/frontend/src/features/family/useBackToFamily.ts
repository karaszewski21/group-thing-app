import { useAppNavigate, useAppSearch } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";

/** Back to `/family` with the current `?returnTo=`, where every family sub-page goes after saving.
 * The add-member page's `?role=` stays behind. */
export function useBackToFamily(): { backToFamily: () => void } {
  const search = useAppSearch();
  const navigate = useAppNavigate();
  const params = new URLSearchParams(search);
  params.delete("role");
  const query = params.toString();
  const familyPath = `${viewPath("family")}${query ? `?${query}` : ""}`;
  return { backToFamily: () => navigate(familyPath) };
}
