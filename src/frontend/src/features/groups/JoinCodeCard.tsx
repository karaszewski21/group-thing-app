import { useId, useState, type ReactNode } from "react";
import type { GroupResponse } from "../../api/groups";
import type { JoinCodeStatus } from "../../hooks/useJoinCode";
import { useToast } from "../../components/shared/useToast";
import { usePublicUrl } from "../../lib/usePublicUrl";
import { termPublicPath } from "../../utils/appHelpers";
import { formatJoinCode } from "../../utils/joinCode";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { Skeleton } from "../../components/shared/Skeleton";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const BUTTON_BASE = `min-h-12 flex-1 basis-32 rounded-full px-4 text-[15px] font-extrabold ${FOCUS}`;
const PRIMARY_CLASS = `${BUTTON_BASE} bg-primary text-on-primary`;
const SECONDARY_CLASS = `${BUTTON_BASE} bg-paper text-ink`;
const TEXT_CLASS = `min-h-11 self-center rounded px-2 text-sm font-extrabold text-primary-fg underline ${FOCUS}`;

interface JoinCodeCardProps {
  group: GroupResponse;
  code: string | null;
  status: JoinCodeStatus;
  onRetry: () => Promise<void>;
  regenerate: () => Promise<void>;
  /** The term „Kopiuj link” points at, with the code in it; without one only the code is offered. */
  termId: string | null;
}

/** The organizer's access code for a PRIVATE group. Presentational: the host
 * page owns `useJoinCode` and passes its result in. A 403 or a disabled query
 * renders nothing. The link carries the code in the fragment, which browsers
 * never send to the server. */
export function JoinCodeCard({ group, code, status, onRetry, regenerate, termId }: JoinCodeCardProps) {
  const titleId = useId();
  const { toast, showToast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const publicUrl = usePublicUrl();

  if (status === "denied" || status === "idle") return null;

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(done);
    } catch {
      showToast("Nie udało się skopiować kodu");
    }
  }

  async function confirmRegenerate() {
    await regenerate();
    setConfirmOpen(false);
    showToast("Wygenerowano nowy kod");
  }

  let body: ReactNode;
  if (status === "ready" && code) {
    body = (
      <>
        <p className="rounded-2xl bg-paper py-3 text-center font-mono text-[28px] font-bold tracking-[.14em] text-ink">
          <span aria-hidden="true">{formatJoinCode(code)}</span>
          <span className="sr-only">{code.split("").join(" ")}</span>
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {termId && (
            <button
              type="button"
              onClick={() =>
                void copy(publicUrl(`${termPublicPath(group, termId)}#code=${code}`), "Skopiowano link")
              }
              className={PRIMARY_CLASS}
            >
              Kopiuj link
            </button>
          )}
          <button
            type="button"
            onClick={() => void copy(code, "Skopiowano kod")}
            className={termId ? SECONDARY_CLASS : PRIMARY_CLASS}
          >
            Kopiuj kod
          </button>
        </div>
        <div className="mt-1 flex flex-col">
          <button type="button" onClick={() => setConfirmOpen(true)} className={TEXT_CLASS}>
            Wygeneruj nowy kod
          </button>
        </div>
      </>
    );
  } else if (status === "error") {
    body = (
      <div className="py-2">
        <p role="alert" className="text-[12.5px] font-semibold text-danger">
          Nie udało się wczytać kodu dostępu.
        </p>
        <button
          type="button"
          onClick={() => void onRetry()}
          className="mt-3 rounded-xl border border-line bg-paper px-4 py-2 text-[13px] font-semibold text-ink transition-colors hover:bg-cream"
        >
          Spróbuj ponownie
        </button>
      </div>
    );
  } else {
    body = (
      <>
        <span className="sr-only">Wczytywanie kodu dostępu…</span>
        <Skeleton tone="primary" className="h-[60px] rounded-[14px]" />
        <div className="mt-3 flex flex-col gap-2">
          <Skeleton className="h-[44px] rounded-[13px]" />
          <Skeleton className="h-[44px] rounded-[13px]" />
        </div>
      </>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={status === "loading" || undefined}
      className="rounded-3xl bg-primary-soft p-4"
    >
      <h3 id={titleId} className="font-serif text-[19px] font-extrabold text-ink">
        Zaproś do grupy
      </h3>
      <p className="mt-0.5 mb-3 text-[13px] text-primary-fg">Nowe osoby wchodzą z tym kodem.</p>
      {body}
      {confirmOpen && (
        <ConfirmDeleteDialog
          tone="primary"
          busyLabel="Generowanie…"
          title="Wygenerować nowy kod?"
          body="Stary kod przestanie działać. Osoby, które już dołączyły, zostają w grupie."
          confirmLabel="Wygeneruj nowy kod"
          fallbackError="Nie udało się wygenerować kodu — spróbuj ponownie"
          onConfirm={confirmRegenerate}
          onClose={() => setConfirmOpen(false)}
        />
      )}
      <div role="status" className="fixed bottom-[90px] left-1/2 z-[120] -translate-x-1/2">
        {toast && (
          <span className="block whitespace-nowrap rounded-full bg-ink px-5 py-[11px] text-sm font-semibold text-on-ink shadow-[0_14px_30px_-14px_var(--color-scrim)]">
            {toast}
          </span>
        )}
      </div>
    </section>
  );
}
