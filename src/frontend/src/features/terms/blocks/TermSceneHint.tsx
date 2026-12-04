"use client";

import { Link } from "../../../routing/navigation";
import { groupEditPath } from "../../../routing/paths";
import { useTermPage } from "../TermPageContext";

/** The organizer's prompt when no scene applies to the term; participants see nothing. */
export function TermSceneHint() {
  const { view } = useTermPage();
  if (!view.isOrganizer || view.group.term?.scene != null) return null;
  return (
    <div className="mx-5 mt-6 flex items-center gap-3 rounded-2xl border border-dashed border-primary bg-primary-soft px-3.5 py-3">
      <span aria-hidden="true" className="text-2xl">
        🎭
      </span>
      <div className="min-w-0 flex-1">
        <b className="block text-ink">Dodaj scenę grupy</b>
        <span className="text-[13px] text-ink-soft">
          Scena pokaże uczestników jak przy ognisku albo na boisku. Widzisz to tylko Ty jako organizator.
        </span>
      </div>
      <Link
        to={groupEditPath(view.group.id)}
        className="flex min-h-11 flex-none items-center rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        Wybierz scenę
      </Link>
    </div>
  );
}
