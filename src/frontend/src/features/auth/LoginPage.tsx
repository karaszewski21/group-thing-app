import { Lock } from "lucide-react";
import { useAppSearchParams } from "../../routing/navigation";
import { AuthGuard } from "../../auth/AuthGuard";
import { AUTH_TAB_PARAM, REGISTER_TAB_VALUE, type AuthTab } from "../../auth/authPaths";
import { AuthTabs } from "./AuthTabs";
import { LoginLayout } from "./LoginLayout";

/** `/login`: logging in and registering on one page, as two tabs. The tab
 * lives in `?mode=register` so links (and a refresh) can open "Załóż
 * konto" directly; `?returnTo=` survives switching tabs and, when present,
 * says the visitor came from a page that needs an account. A logged-in
 * visitor is sent on by AuthGuard: to `returnTo`, or to their role's home. */
export function LoginPage() {
  const [searchParams, setSearchParams] = useAppSearchParams();
  const tab: AuthTab = searchParams.get(AUTH_TAB_PARAM) === REGISTER_TAB_VALUE ? "register" : "login";
  const returning = Boolean(searchParams.get("returnTo"));

  function selectTab(next: AuthTab) {
    setSearchParams(
      (params) => {
        if (next === "register") params.set(AUTH_TAB_PARAM, REGISTER_TAB_VALUE);
        else params.delete(AUTH_TAB_PARAM);
        return params;
      },
      { replace: true },
    );
  }

  return (
    <AuthGuard requireAuth={false}>
      <LoginLayout>
        {returning && (
          <p className="mb-4 flex items-center gap-2.5 rounded-2xl bg-accent-soft px-3 py-2.5 text-sm leading-snug">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 flex-none items-center justify-center rounded-[10px] bg-paper"
            >
              <Lock className="h-4 w-4 text-accent-fg" />
            </span>
            <span>
              <b>Ta strona wymaga konta.</b> Po zalogowaniu od razu tam wrócisz.
            </span>
          </p>
        )}
        <AuthTabs tab={tab} onSelect={selectTab} />
      </LoginLayout>
    </AuthGuard>
  );
}
