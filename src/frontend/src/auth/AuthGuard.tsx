import { Navigate, useAppPathname, useAppSearch, useAppSearchParams } from "../routing/navigation";
import { useAuth } from "./AuthContext";
import { authPath } from "./authPaths";
import { homePath } from "./homePath";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { hasTokenExpired } from "./session";
import { usePublicHost } from "../routing/publicHostContext";
import { isSafeReturnTarget } from "../utils/url";

interface AuthGuardProps {
  children: ReactNode;
  requireAuth?: boolean;
}

/** `requireAuth` pages send a visitor without a session to the login page.
 * A `requireAuth={false}` page (/login's two tabs) sends a logged-in user on
 * to a safe `?returnTo=` (a path, or a page on the apex or an Organization
 * subdomain), else to `homePath(permissions)`: ADMIN to `/admin/analytics`,
 * PLUGIN_MANAGEMENT-only staff to `/admin/products`, everyone else to the
 * panel's Start at "/". The `/admin` page itself sits outside the admin
 * shell, so it wraps its own `AdminHomeRedirect` in `ClientOnly` + this guard. */
export function AuthGuard({ children, requireAuth = true }: AuthGuardProps) {
  const { token: currentToken, permissions, expireSession } = useAuth();
  const { config } = usePublicHost();
  const pathname = useAppPathname();
  // A token that expired while the tab was open counts as signed out.
  const stale = currentToken !== null && hasTokenExpired(currentToken);
  const token = stale ? null : currentToken;
  useEffect(() => {
    if (stale) expireSession();
  }, [stale, expireSession]);

  const search = useAppSearch();
  const [searchParams] = useAppSearchParams();

  if (requireAuth && !token) {
    const returnTo = pathname + search;
    return <Navigate to={authPath("login", returnTo)} replace />;
  }

  if (!requireAuth && token) {
    const requested = searchParams.get("returnTo");
    // A full load: routes the client router fetched as a guest (a protected
    // returnTo redirected to /login, `/` without the /home rewrite) are stale
    // now. An absolute returnTo (an Organization subdomain page) is loaded as is.
    return <Navigate to={isSafeReturnTarget(requested, config) ? requested : homePath(permissions)} reload />;
  }

  return <>{children}</>;
}
