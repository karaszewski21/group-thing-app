import { useEmailVerificationRequest } from "../../hooks/useEmailVerificationRequest";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** The Home bar asking to confirm the address. Shown only while
 * `emailVerified` is `false` (`null`: email is off or there is no address);
 * `onDismiss` adds a ✕ that hides it. */
export function VerifyEmailBanner({
  emailVerified,
  email,
  onDismiss,
}: {
  emailVerified: boolean | null;
  email: string | null;
  onDismiss?: () => void;
}) {
  if (emailVerified !== false) return null;
  return <UnverifiedBanner email={email} onDismiss={onDismiss} />;
}

function UnverifiedBanner({ email, onDismiss }: { email: string | null; onDismiss?: () => void }) {
  const { request, sending, sent, secondsLeft, error } = useEmailVerificationRequest();
  const coolingDown = sent && secondsLeft > 0;

  return (
    <div>
      <div className="flex min-h-12 items-center gap-2 rounded-2xl bg-lime-soft py-1.5 pr-1.5 pl-3.5">
        <p role="status" className="min-w-0 flex-1 text-sm leading-snug text-ink-soft">
          {sent ? (
            <>
              <b className="font-extrabold text-ink">Sprawdź skrzynkę</b> — link jest na {email ?? "Twoim adresie"}
            </>
          ) : (
            <>
              <b className="font-extrabold text-ink">Potwierdź e-mail</b> — wyślemy Ci link
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => {
            if (!coolingDown) void request();
          }}
          disabled={sending}
          aria-disabled={coolingDown || undefined}
          className={`flex min-h-9 flex-none items-center rounded-full bg-paper px-3.5 text-[13.5px] font-extrabold text-[#56701f] disabled:opacity-60 aria-disabled:opacity-60 ${FOCUS}`}
        >
          {sent ? "Wyślij ponownie" : "Wyślij link"}
        </button>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Ukryj przypomnienie o e-mailu"
            className={`flex h-9 w-9 flex-none items-center justify-center rounded-full text-ink-soft hover:bg-paper ${FOCUS}`}
          >
            <span aria-hidden="true">✕</span>
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 px-1 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
