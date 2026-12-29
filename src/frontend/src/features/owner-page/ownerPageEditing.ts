import { createContext, useContext } from "react";
import type { OwnerMedia } from "../../api/media";
import type { MediaActions } from "../../hooks/useMediaActions";

/** One shape a page's banner takes: width divided by height. */
export interface CoverShape {
  label: string;
  ratio: number;
}

/** Everything the page's blocks need to put the owner's own controls in
 * place: 📷 on the banner and the logo or avatar, ✏️ at the name and the
 * description, ＋ and a bin in the gallery, and "Zmień design". */
export interface OwnerPageEditing {
  /** The square photo next to the name: an Organization's logo or a person's avatar. */
  faceKind: "LOGO" | "AVATAR";
  /** The owner's media in any moderation status. */
  media: OwnerMedia[];
  /** The banner shapes of the page's layouts, the current layout's first. */
  coverShapes: CoverShape[];
  actions: MediaActions;
  initials: string;
  name: { label: string; hint: string; editLabel: string; save: (name: string) => Promise<void> };
  about: { label: string; placeholder: string; addLabel: string; editLabel: string; save: (about: string | null) => Promise<void> };
  openDesign: () => void;
  /** A short status message after a change. */
  notify: (message: string) => void;
}

export const OwnerPageEditingContext = createContext<OwnerPageEditing | null>(null);

/** The owner's controls, or `null` for a visitor (the blocks then render as before). */
export function useOwnerPageEditing(): OwnerPageEditing | null {
  return useContext(OwnerPageEditingContext);
}
