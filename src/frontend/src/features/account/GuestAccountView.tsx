import { authPath } from "../../auth/authPaths";
import { BTN_PRIMARY } from "../../components/shared/uiStyles";
import { Link } from "../../routing/navigation";
import { AccountInfoSection } from "./AccountInfoSection";

const ACTION = "flex min-h-11 flex-1 items-center justify-center px-4 text-[15px]";
const BTN_SECONDARY =
  "rounded-full border-[1.5px] border-line bg-paper font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** Konto for a visitor without a session: an invitation to log in or sign
 * up, then the Informacje section. Makes no API calls. */
export function GuestAccountView() {
  return (
    <>
      <h1 className="mb-4 font-serif text-[22px] leading-tight font-extrabold tracking-tight text-ink">Konto</h1>
      <div className="rounded-3xl bg-primary-soft p-4">
        <h2 className="font-serif text-xl font-extrabold text-ink">Witaj w gooo!</h2>
        <p className="mt-1 text-[15px] text-ink">
          Zaloguj się, żeby oddawać i wymieniać rzeczy, zapisywać się na spotkania i pisać do innych.
        </p>
        <div className="mt-3 flex gap-2">
          <Link to={authPath("login")} className={`${BTN_PRIMARY} ${ACTION}`}>
            Zaloguj się
          </Link>
          <Link to={authPath("register")} className={`${BTN_SECONDARY} ${ACTION}`}>
            Załóż konto
          </Link>
        </div>
      </div>
      <AccountInfoSection />
    </>
  );
}
