import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { sessionFromToken } from "../auth/session";
import { CONSENT_COOKIE, parseConsent } from "../features/consent/consentCookie";
import { publicHostForRequest } from "../lib/publicHostServer";
import { bricolage, figtree } from "./fonts";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gooo",
  icons: { icon: { url: "/favicon.ico", sizes: "any" } },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const initialSession = sessionFromToken(cookieStore.get("auth_token")?.value);
  const initialConsent = parseConsent(cookieStore.get(CONSENT_COOKIE)?.value, new Date());
  const publicHost = await publicHostForRequest();
  return (
    <html lang="pl" className={`${figtree.variable} ${bricolage.variable}`} suppressHydrationWarning>
      <body>
        <div id="root">
          <Providers initialSession={initialSession} initialConsent={initialConsent} publicHost={publicHost}>{children}</Providers>
        </div>
      </body>
    </html>
  );
}
