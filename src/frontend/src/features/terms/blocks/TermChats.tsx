"use client";

import { useOpenAndNavigate } from "../../../hooks/useOpenAndNavigate";
import { useTermPage } from "../TermPageContext";

const CHAT_BUTTON =
  "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-line bg-paper px-3 text-[13px] font-extrabold text-ink hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60";

/** "Czat terminu" / "Czat grupy", gated on server flags only, and „Zapytaj
 * organizatora” (a private TERM_ORG chat) for a logged-in non-organizer of a
 * group that has one: before signing up in an organizer card with a hint,
 * afterwards next to the term chat. Each opens (or creates) the chat and goes
 * to its thread, or shows the error inline. */
export function TermChats() {
  const { view, isLoggedIn } = useTermPage();
  const { open, busy, error } = useOpenAndNavigate();
  const { group, isActiveAttendee, isMember, isOrganizer } = view;
  const termId = group.term?.id ?? null;
  const showTermChat = termId !== null && isLoggedIn && (isActiveAttendee || isOrganizer);
  const showGroupChat = isLoggedIn && group.visibility === "PRIVATE" && (isMember || isOrganizer);
  const showAsk = termId !== null && isLoggedIn && !isOrganizer && group.organizer_party_id !== null;
  const askInCard = showAsk && !isActiveAttendee;
  const askInRow = showAsk && isActiveAttendee;
  if (!showTermChat && !showGroupChat && !showAsk) return null;

  const askButton = (
    <button
      type="button"
      className={CHAT_BUTTON}
      disabled={busy}
      onClick={() => {
        if (termId !== null) void open({ kind: "TERM_ORG", id: termId });
      }}
    >
      <span aria-hidden="true">❓</span> Zapytaj organizatora
    </button>
  );

  return (
    <div className="mt-2.5">
      {askInCard && (
        <div className="rounded-2xl border border-line bg-cream p-3.5">
          <p className="text-sm font-extrabold text-ink">
            {group.organizer_display_name ? `Organizator: ${group.organizer_display_name}` : "Organizator"}
          </p>
          <p className="mt-0.5 text-[13px] text-ink-soft">
            Masz pytanie przed zapisem? Napisz prywatnie do organizatora.
          </p>
          <div className="mt-2.5 flex">{askButton}</div>
        </div>
      )}
      {(showTermChat || showGroupChat || askInRow) && (
        <div className={`flex flex-wrap gap-2 ${askInCard ? "mt-2.5" : ""}`}>
          {showTermChat && (
            <button
              type="button"
              className={CHAT_BUTTON}
              disabled={busy}
              onClick={() => void open({ kind: "TERM", id: termId })}
            >
              <span aria-hidden="true">💬</span> Czat terminu
            </button>
          )}
          {askInRow && askButton}
          {showGroupChat && (
            <button
              type="button"
              className={CHAT_BUTTON}
              disabled={busy}
              onClick={() => void open({ kind: "GROUP", id: group.id })}
            >
              <span aria-hidden="true">👥</span> Czat grupy
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-xs font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
