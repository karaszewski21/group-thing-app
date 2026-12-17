import type { AuthTab } from "../../auth/authPaths";
import { Link } from "../../routing/navigation";
import { PRIVACY_PATH, TERMS_OF_SERVICE_PATH } from "../../routing/paths";
import { AUTH_LINK } from "./authStyles";
import { useGoogleSignIn } from "./useGoogleSignIn";

/** The "Sign in with Google" button above the email form, then a reserved
 * status line (or the error), the Regulamin notice (a Google sign-in can
 * create an account from either tab) and the "lub emailem" divider. Renders
 * nothing while Google login is unavailable, except an error left by a failed
 * sign-in. On success the host (`/login`'s AuthGuard, or `AuthSheet`) reacts
 * to the token. `onNavigateAway` runs when a notice link leaves the page. */
export function SocialAuthButtons({
  tab,
  onSwitchToLogin,
  onNavigateAway,
}: {
  tab: AuthTab;
  onSwitchToLogin: () => void;
  onNavigateAway?: () => void;
}) {
  const { status, slotRef, error } = useGoogleSignIn(tab);

  if (status === "hidden" && !error) return null;

  const alert = error && (
    <div role="alert" className="mt-2 rounded-2xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
      {error.message}
      {error.isConflict && tab === "register" && (
        <>
          {" "}
          <button type="button" onClick={onSwitchToLogin} className="font-semibold underline">
            Zaloguj się
          </button>
        </>
      )}
    </div>
  );

  if (status === "hidden") return <div className="mb-4">{alert}</div>;

  return (
    <div className="mb-2.5">
      <div className="flex min-h-11 justify-center">
        {status === "loading" ? (
          <div aria-hidden="true" className="h-11 w-full max-w-[400px] animate-pulse rounded-full bg-line" />
        ) : (
          <div ref={slotRef} className="flex w-full justify-center" />
        )}
      </div>
      {alert || <p role="status" className="mt-1 min-h-1 text-center text-xs text-ink-soft" />}
      <p className="m-0 mt-1 text-center text-xs text-ink-soft">
        Logując się przez Google, akceptujesz{" "}
        <Link to={TERMS_OF_SERVICE_PATH} className={AUTH_LINK} onClick={onNavigateAway}>
          Regulamin
        </Link>{" "}
        i znasz{" "}
        <Link to={PRIVACY_PATH} className={AUTH_LINK} onClick={onNavigateAway}>
          Politykę prywatności
        </Link>
        .
      </p>
      <div className="mt-1 flex items-center gap-2.5 text-[13px] font-bold text-ink-soft">
        <span className="h-px flex-1 bg-line" />
        lub emailem
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
