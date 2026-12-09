import type { ReactNode } from "react";
import Image from "next/image";

/* In the logo's colours: its green, its orange, and white with the green. */
const BADGES = [
  { label: "Oddawaj", tone: "bg-primary text-on-primary" },
  { label: "Zamieniaj", tone: "bg-orange text-ink" },
  { label: "Zbieraj punkty", tone: "bg-paper text-primary-fg" },
];

/* On a phone the badges sit at the top and the tabs further down, leaving the
 * photo uncovered between them; it fades under the tabs and the Google
 * button and is gone by the email form, which still fits on the first screen. */
const PHONE_TOP = "20px";

/** `/login`'s shell: the photo as the page background — on a phone across the
 * top, fading downwards into the page, from `md` on the left, fading to the
 * right — with the badges (and from `md` the slogan) and the form lying on it, no card. */
export function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <div
      style={{ ["--login-top" as string]: PHONE_TOP }}
      className="relative flex flex-1 overflow-hidden bg-cream font-sans text-ink"
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[calc(var(--login-top)+340px)] md:inset-y-0 md:right-auto md:h-auto md:w-[66%]"
      >
        <Image
          src="/assets/zdjecie_logowanie_dom.webp"
          alt=""
          fill
          priority
          sizes="(min-width: 768px) 66vw, 100vw"
          className="object-cover object-[center_30%]"
        />
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[calc(var(--login-top)+350px)] bg-[linear-gradient(180deg,transparent_45%,color-mix(in_srgb,var(--color-cream)_40%,transparent)_58%,color-mix(in_srgb,var(--color-cream)_65%,transparent)_72%,color-mix(in_srgb,var(--color-cream)_85%,transparent)_84%,var(--color-cream)_94%)] md:hidden"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 hidden bg-[linear-gradient(90deg,transparent_40%,color-mix(in_srgb,var(--color-cream)_55%,transparent)_50%,color-mix(in_srgb,var(--color-cream)_90%,transparent)_58%,var(--color-cream)_66%)] md:block"
      />

      <div className="relative mx-auto flex w-full max-w-295 flex-col px-4 pt-(--login-top) pb-10 md:items-end md:justify-center md:px-10 md:py-10">
        <div className="flex w-full flex-col md:w-110">
          <ul aria-label="Co tu zrobisz" className="mb-42 flex flex-wrap gap-1.5 md:mb-4">
            {BADGES.map((badge) => (
              <li
                key={badge.label}
                className={`rounded-full px-2.5 py-1 text-xs font-extrabold shadow-[0_2px_8px_-2px_rgba(20,28,24,0.35)] md:text-[13px] ${badge.tone}`}
              >
                {badge.label}
              </li>
            ))}
          </ul>
          <h1 className="sr-only md:not-sr-only md:mb-4 md:font-serif md:text-[40px] md:leading-[1.04] md:font-extrabold md:tracking-tight">
            Oddawaj, zamieniaj, spotykaj się
          </h1>
          {children}
        </div>
      </div>
    </div>
  );
}
