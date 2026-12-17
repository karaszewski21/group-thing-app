"use client";

import { ChakraProvider } from "@chakra-ui/react";
import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { useServerInsertedHTML } from "next/navigation";
import { useState, type ReactNode } from "react";
import { getQueryClient } from "../api/queryClient";
import { AuthProvider } from "../auth/AuthContext";
import { PageViewTracker } from "../features/analytics/PageViewTracker";
import type { ConsentState } from "../features/consent/consentCookie";
import { ConsentContext } from "../features/consent/useCookieConsent";
import type { InitialSession } from "../auth/session";
import { NavigationTracker } from "../routing/NavigationTracker";
import { PublicHostContext } from "../routing/publicHostContext";
import { setBrowserPublicHost } from "../routing/publicHostStore";
import type { PublicHost } from "../routing/subdomains";
import { system } from "../theme/system";

/** Collects the Emotion styles Chakra inserts while rendering on the server
 * and writes them into the streamed `<head>`, instead of Emotion's inline
 * `<style>` siblings, which the client does not render and so fails to hydrate. */
function EmotionRegistry({ children }: { children: ReactNode }) {
  const [registry] = useState(() => {
    // Appended, not prepended: a client-inserted `@layer recipes{…}` block
    // ahead of globals.css would make `recipes` the lowest layer, under
    // Tailwind's preflight, which then resets every Chakra button and input.
    const cache = createCache({ key: "css" });
    cache.compat = true;
    const insert = cache.insert;
    let inserted: { name: string; isGlobal: boolean }[] = [];
    cache.insert = (...args) => {
      const [selector, serialized] = args;
      if (cache.inserted[serialized.name] === undefined) inserted.push({ name: serialized.name, isGlobal: !selector });
      return insert(...args);
    };
    const flush = () => {
      const flushed = inserted;
      inserted = [];
      return flushed;
    };
    return { cache, flush };
  });

  useServerInsertedHTML(() => {
    const inserted = registry.flush();
    if (inserted.length === 0) return null;
    const globals: { name: string; style: string }[] = [];
    let styles = "";
    let names = "";
    for (const { name, isGlobal } of inserted) {
      const style = registry.cache.inserted[name];
      if (typeof style !== "string") continue;
      if (isGlobal) {
        globals.push({ name, style });
      } else {
        styles += style;
        names += ` ${name}`;
      }
    }
    return (
      <>
        {globals.map(({ name, style }) => (
          <style key={name} data-emotion={`${registry.cache.key}-global ${name}`} dangerouslySetInnerHTML={{ __html: style }} />
        ))}
        {styles && <style data-emotion={`${registry.cache.key}${names}`} dangerouslySetInnerHTML={{ __html: styles }} />}
      </>
    );
  });

  return <CacheProvider value={registry.cache}>{children}</CacheProvider>;
}

/** Provides the request's public host and, in the browser, writes it to the
 * store during render, so it is set before any descendant layout effect
 * (`AuthProvider`'s session reconcile included). */
export function PublicHostProvider({ children, publicHost }: { children: ReactNode; publicHost: PublicHost }) {
  if (typeof window !== "undefined") setBrowserPublicHost(publicHost);
  return <PublicHostContext.Provider value={publicHost}>{children}</PublicHostContext.Provider>;
}

export function Providers({
  children,
  initialSession,
  initialConsent,
  publicHost,
}: {
  children: ReactNode;
  initialSession: InitialSession | null;
  initialConsent: ConsentState;
  publicHost: PublicHost;
}) {
  return (
    <PublicHostProvider publicHost={publicHost}>
      <QueryClientProvider client={getQueryClient()}>
        <EmotionRegistry>
          <ChakraProvider value={system}>
            <AuthProvider initialSession={initialSession}>
              <ConsentContext.Provider value={initialConsent}>
                <NavigationTracker />
                <PageViewTracker />
                {children}
              </ConsentContext.Provider>
            </AuthProvider>
          </ChakraProvider>
        </EmotionRegistry>
      </QueryClientProvider>
    </PublicHostProvider>
  );
}
