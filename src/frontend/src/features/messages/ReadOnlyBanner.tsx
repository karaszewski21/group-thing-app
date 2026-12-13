import { useState } from "react";
import type { ConversationResponse, ReadOnlyReason } from "../../api/conversations";
import { useChatSafety } from "../../hooks/useChatSafety";
import { useOpenAndNavigate } from "../../hooks/useOpenAndNavigate";

type Reason = NonNullable<ReadOnlyReason>;

const READ_ONLY_BANNER: Record<Reason, (conversation: ConversationResponse) => string> = {
  GROUP_DELETED: () => "Grupa usunięta — czat jest tylko do odczytu",
  GROUP_PUBLIC: () => "Grupa jest publiczna — czat jest tylko do odczytu",
  CHAT_BANNED: () => "Twoje konto ma zablokowaną możliwość pisania na czacie.",
  ORGANIZER_CHANGED: () => "Organizator się zmienił — rozmowa jest tylko do odczytu.",
  BLOCKED_BY_ME: () => "Zablokowałeś(aś) tę osobę.",
  BLOCKED: () => "Nie możesz już pisać w tej rozmowie.",
  ARCHIVED: (conversation) => `Rozmowa jest w archiwum (brak wiadomości od ${conversation.archive_after_days} dni).`,
};

const ACTION_CLASS =
  "rounded-full bg-primary px-3.5 py-1.5 text-xs font-extrabold text-on-primary disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** Replaces the composer of a read-only chat: why it cannot be written to
 * and, where the caller can change that, the one action that does
 * („Odblokuj”, „Wznów rozmowę”, „Zapytaj nowego organizatora”). */
export function ReadOnlyBanner({ conversation, reason }: { conversation: ConversationResponse; reason: Reason }) {
  return (
    <div data-testid="read-only-banner" className="flex flex-none flex-col items-center gap-2 border-t border-line bg-stage p-3.5 text-center">
      <p role="status" className={`text-[12.5px] font-bold ${reason === "CHAT_BANNED" ? "text-danger" : "text-ink-soft"}`}>
        {READ_ONLY_BANNER[reason](conversation)}
      </p>
      <BannerAction conversation={conversation} reason={reason} />
    </div>
  );
}

function BannerAction({ conversation, reason }: { conversation: ConversationResponse; reason: Reason }) {
  const { unblock, reopen } = useChatSafety();
  const opener = useOpenAndNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(write: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await write();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Coś poszło nie tak — spróbuj ponownie");
    } finally {
      setBusy(false);
    }
  }

  let label: string;
  let action: () => Promise<void>;
  if (reason === "BLOCKED_BY_ME") {
    label = "Odblokuj";
    action = () => unblock(conversation.id);
  } else if (reason === "ARCHIVED") {
    label = "Wznów rozmowę";
    action = () => reopen(conversation.id);
  } else if (reason === "ORGANIZER_CHANGED" && conversation.counterpart_is_organizer && conversation.term_id !== null) {
    const termId = conversation.term_id;
    label = "Zapytaj nowego organizatora";
    action = () => opener.open({ kind: "TERM_ORG", id: termId });
  } else {
    return null;
  }

  const shownError = error ?? opener.error;
  return (
    <>
      <button
        type="button"
        onClick={() => void run(action)}
        disabled={busy || opener.busy}
        aria-busy={busy || opener.busy || undefined}
        className={ACTION_CLASS}
      >
        {label}
      </button>
      {shownError && (
        <p role="alert" className="text-xs font-semibold text-danger">
          {shownError}
        </p>
      )}
    </>
  );
}
