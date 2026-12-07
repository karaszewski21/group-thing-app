import { useState } from "react";
import type { OrganizerTheme } from "../../api/groups";
import { useAppSearchParams } from "../../routing/navigation";
import { DESIGN_SHEET_PARAM } from "../../routing/paths";
import { diffDraft, type DraftChanges } from "../editor/draft";

/** What "Zmień design" chooses: the layout and the colors. */
export interface Design {
  pageLayout: string;
  theme: OrganizerTheme;
}

function asDraft(design: Design) {
  return { name: "", about: "", ...design };
}

/** The "Zmień design" sheet, open while the page's URL carries
 * `?design=1` (so links can open it). While it is open the page shows the
 * choice being made (`current`); closing drops the choice. `changes` are the
 * stored fields the choice differs in. */
export function useDesignSheet(stored: Design) {
  const [searchParams, setSearchParams] = useAppSearchParams();
  const open = searchParams.get(DESIGN_SHEET_PARAM) === "1";
  const [draft, setDraft] = useState<Design | null>(null);
  const current = open && draft ? draft : stored;
  const changes: DraftChanges = diffDraft(asDraft(current), asDraft(stored));

  function setOpen(next: boolean) {
    setDraft(null);
    setSearchParams(
      (params) => {
        if (next) params.set(DESIGN_SHEET_PARAM, "1");
        else params.delete(DESIGN_SHEET_PARAM);
        return params;
      },
      { replace: true },
    );
  }

  return {
    open,
    current,
    changes,
    dirty: Object.keys(changes).length > 0,
    change: setDraft,
    openSheet: () => setOpen(true),
    close: () => setOpen(false),
  };
}
