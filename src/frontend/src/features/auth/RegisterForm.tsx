import { useId, useState, type FormEvent } from "react";
import { useAuth } from "../../auth/AuthContext";
import { Link } from "../../routing/navigation";
import { PRIVACY_PATH, TERMS_OF_SERVICE_PATH } from "../../routing/paths";
import { EmailInput, PasswordInput } from "./AuthInputs";
import { AUTH_LINK, LOGIN_LABEL, LOGIN_SUBMIT } from "./authStyles";

const DUPLICATE_EMAIL_MESSAGE = "Ten email jest już zarejestrowany, zaloguj się";

/** The "Załóż konto" tab of `/login` and of `AuthSheet`: email and password
 * only, every new account starts as a guest. A duplicate email offers
 * `onSwitchToLogin`, the host's login tab. `onNavigateAway` runs when a link
 * leaves the form's page (the sheet closes). */
export function RegisterForm({
  onSwitchToLogin,
  onNavigateAway,
}: {
  onSwitchToLogin: () => void;
  onNavigateAway?: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const id = useId();

  const canSubmit = Boolean(email && password && !loading);
  const duplicate = error === DUPLICATE_EMAIL_MESSAGE;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register({ email, password });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zarejestrować");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
      <div>
        <label htmlFor={`${id}-email`} className={LOGIN_LABEL}>
          Email
        </label>
        <EmailInput
          id={`${id}-email`}
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ty@przyklad.pl"
          invalid={duplicate}
          aria-describedby={duplicate ? `${id}-error` : undefined}
        />
      </div>

      <div>
        <label htmlFor={`${id}-password`} className={LOGIN_LABEL}>
          Hasło
        </label>
        <PasswordInput
          id={`${id}-password`}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Wymyśl hasło"
        />
      </div>

      {error && (
        <div id={`${id}-error`} role="alert" className="rounded-2xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
          {error}
          {duplicate && (
            <>
              {" "}
              <button type="button" onClick={onSwitchToLogin} className="font-semibold underline">
                Zaloguj się
              </button>
            </>
          )}
        </div>
      )}

      <button type="submit" disabled={!canSubmit} className={`mt-1 ${LOGIN_SUBMIT}`}>
        {loading ? "Zakładanie konta…" : "Załóż konto"}
      </button>
      <p className="m-0 text-center text-[13px] text-ink-soft">
        Zakładając konto, akceptujesz{" "}
        <Link to={TERMS_OF_SERVICE_PATH} className={AUTH_LINK} onClick={onNavigateAway}>
          Regulamin
        </Link>{" "}
        i znasz{" "}
        <Link to={PRIVACY_PATH} className={AUTH_LINK} onClick={onNavigateAway}>
          Politykę prywatności
        </Link>
        .
      </p>
    </form>
  );
}
