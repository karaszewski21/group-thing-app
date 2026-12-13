import { useState, type FormEvent } from "react";
import type { ChatReportReason } from "../../api/conversations";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { BTN_GHOST, BTN_LG, FIELD } from "../../components/shared/uiStyles";
import { useChatSafety } from "../../hooks/useChatSafety";

const COMMENT_MAX = 500;

const REASONS: { value: ChatReportReason; label: string }[] = [
  { value: "NATARCZYWY", label: "Natarczywe wiadomości" },
  { value: "BOT", label: "Bot / konto automatyczne" },
  { value: "SPAM", label: "Spam lub oszustwo" },
];

/** „Zgłoś do administratora” for the other side of a 1:1 chat: a reason, an
 * optional comment and „Zablokuj też tę osobę” (checked by default). A
 * failure stays in the sheet as an inline alert; success closes it. */
export function ReportSheet({
  conversationId,
  name,
  onClose,
}: {
  conversationId: string;
  name: string;
  onClose: () => void;
}) {
  const { report } = useChatSafety();
  const [reason, setReason] = useState<ChatReportReason>("NATARCZYWY");
  const [comment, setComment] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const trimmed = comment.trim();
    try {
      await report(conversationId, {
        reason,
        ...(trimmed ? { comment: trimmed } : {}),
        also_block: alsoBlock,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Nie udało się wysłać zgłoszenia — spróbuj ponownie");
      setBusy(false);
    }
  }

  return (
    <ModalSheet title={`Zgłoś ${name}`} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <p className="text-[13px] text-ink-soft">
          Administrator zobaczy powód, Twój opis i ostatnie wiadomości tej osoby z tej rozmowy.
        </p>
        <fieldset className="mt-1">
          <legend className="sr-only">Powód zgłoszenia</legend>
          {REASONS.map((option) => (
            <label
              key={option.value}
              className="mt-2 flex cursor-pointer items-center gap-2.5 rounded-2xl border-[1.5px] border-line bg-paper px-3 py-2.5 has-checked:border-primary"
            >
              <input
                type="radio"
                name="chat-report-reason"
                value={option.value}
                checked={reason === option.value}
                onChange={() => setReason(option.value)}
                className="accent-primary"
              />
              <span className="text-[13px] font-extrabold text-ink">{option.label}</span>
            </label>
          ))}
        </fieldset>
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={COMMENT_MAX}
          rows={3}
          aria-label="Opis (opcjonalnie)"
          placeholder="Opisz krótko, co się dzieje (opcjonalnie)"
          className={`${FIELD} mt-3 block w-full resize-y`}
        />
        <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[13px] text-ink-soft">
          <input
            type="checkbox"
            checked={alsoBlock}
            onChange={(event) => setAlsoBlock(event.target.checked)}
            className="accent-primary"
          />
          Zablokuj też tę osobę
        </label>
        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex gap-2.5">
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy || undefined}
            className="min-h-[44px] flex-1 rounded-full bg-danger px-4 py-2.5 text-sm font-extrabold text-paper disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            {busy ? "Wysyłanie…" : "Wyślij zgłoszenie"}
          </button>
          <button type="button" onClick={onClose} disabled={busy} className={`${BTN_GHOST} ${BTN_LG} min-h-[44px]`}>
            Anuluj
          </button>
        </div>
      </form>
    </ModalSheet>
  );
}
