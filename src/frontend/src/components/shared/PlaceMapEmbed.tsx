"use client";

import { useEffect, useRef, useState } from "react";
import { useCookieConsent } from "../../features/consent/useCookieConsent";
import { buildMapsEmbedUrl } from "../../lib/googleMaps";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** A read-only Google map pinning `query`; nothing without a Maps key.
 * Without maps consent a placeholder takes the iframe's slot: „Pokaż mapę”
 * loads this map only, „Zawsze pokazuj mapy” saves the consent for all. */
export function PlaceMapEmbed({ query, zoom, title }: { query: string; zoom: number; title: string }) {
  const { maps, functional, save } = useCookieConsent();
  const [revealed, setRevealed] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (revealed) iframeRef.current?.focus();
  }, [revealed]);

  const src = buildMapsEmbedUrl(query, zoom);
  if (!src) return null;
  if (maps || revealed) {
    return (
      <iframe
        ref={iframeRef}
        src={src}
        title={title}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        className="mt-2.5 block h-44 w-full rounded-xl border-0 bg-cream"
      />
    );
  }
  return (
    <div
      role="group"
      aria-label={title}
      className="mt-2.5 flex min-h-44 w-full flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-[repeating-linear-gradient(45deg,var(--color-cream)_0_10px,var(--color-stage)_10px_20px)] px-4 py-2.5 text-center"
    >
      <span aria-hidden="true" className="text-2xl leading-none">
        🗺️
      </span>
      <p className="mt-1 text-sm font-extrabold text-ink">Mapa Google jest ukryta</p>
      <p className="mt-0.5 text-[12.5px] leading-snug text-ink-soft">
        Po wczytaniu Google może zapisać pliki cookie na Twoim urządzeniu.
      </p>
      <button
        type="button"
        onClick={() => setRevealed(true)}
        className={`mt-2 min-h-10 rounded-full bg-primary px-5 text-sm font-extrabold text-on-primary hover:brightness-95 ${FOCUS_RING}`}
      >
        Pokaż mapę
      </button>
      <button
        type="button"
        onClick={() => save({ maps: true, functional })}
        className={`mt-1 min-h-8 rounded px-1 text-[13px] font-bold text-primary-fg underline underline-offset-2 ${FOCUS_RING}`}
      >
        Zawsze pokazuj mapy
      </button>
    </div>
  );
}
