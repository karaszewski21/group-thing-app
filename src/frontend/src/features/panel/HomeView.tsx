import { useState } from "react";
import { Link } from "../../routing/navigation";
import { useAuth } from "../../auth/AuthContext";
import { useClientValue } from "../../lib/useClientValue";
import { BuildingIcon, CalendarPlusIcon } from "../../components/shared/appIcons";
import { HintCard } from "../../components/shared/appComponents";
import { designPath, viewPath } from "../../routing/paths";
import { VerifyEmailBanner } from "../email/VerifyEmailBanner";
import { HomeFeed } from "../home/HomeFeed";
import { useAppData } from "./appDataStore";


/** The `localStorage` key of a home hint's "dismissed" flag for one account. */
function hintKey(flag: string, username: string | null): string {
  return `${flag}:${username ?? ""}`;
}

/** A dismissible banner's flag: read from storage in the browser, written on dismiss. */
function useDismissibleHint(storageKey: string): [boolean, () => void] {
  const stored = useClientValue(() => localStorage.getItem(storageKey) === "1", false);
  const [dismissedNow, setDismissedNow] = useState(false);
  function dismiss() {
    localStorage.setItem(storageKey, "1");
    setDismissedNow(true);
  }
  return [stored || dismissedNow, dismiss];
}

/** The logged-in home: the newest items lead the page (with the location and
 * offer-type chips), then meetings and the dismissible hints. Own item counts
 * and reservations live on Konto. */
export function HomeView() {
  const { profile, organizationSlug, myGroups, items, openFirstTermStepper } = useAppData();
  const { username } = useAuth();
  // Dismissed flags are per account (`hintKey`): a browser shared by several
  // accounts never hides a new account's hints because another dismissed them.
  //  - "Załóż grupę": no led group yet
  //  - "Stwórz wizytówkę": groups but no Organization
  //  - "Dopracuj stronę organizacji": groups and an Organization
  //  - "Dodaj swój pierwszy termin": groups but no term
  const [hintCreateGroupDismissed, dismissCreateGroupHint] = useDismissibleHint(
    hintKey("hint_create_group_dismissed", username),
  );
  const [hintCreateOrgDismissed, dismissCreateOrgHint] = useDismissibleHint(
    hintKey("hint_create_org_dismissed", username),
  );
  const [hintOrgFirstTermDismissed, dismissOrgFirstTermHint] = useDismissibleHint(
    hintKey("hint_org_first_term_dismissed", username),
  );
  const [hintOrgPolishDismissed, dismissOrgPolishHint] = useDismissibleHint(
    hintKey("hint_org_polish_dismissed", username),
  );
  const [hintVerifyDismissed, dismissVerifyHint] = useDismissibleHint(
    hintKey("hint_verify_email_dismissed", username),
  );

  if (!profile) return null;

  const hasGroups = myGroups.length > 0;

  return (
    <>
      <h1 className="sr-only">Start</h1>
      {!hintVerifyDismissed && (
        <div className="mb-4">
          <VerifyEmailBanner
            emailVerified={profile.email_verified}
            email={profile.email}
            onDismiss={dismissVerifyHint}
          />
        </div>
      )}

      <HomeFeed
        panel
        afterItems={
          items.length === 0 && (
            <section
              aria-labelledby="home-first-item"
              className="-mt-3 flex items-center gap-3 rounded-[20px] bg-primary-soft py-3.5 pr-3.5 pl-4 md:-mt-6"
            >
              <div className="min-w-0 flex-1">
                <h2 id="home-first-item" className="text-[15.5px] font-extrabold text-ink">
                  Masz coś do oddania?
                </h2>
                <p className="text-[13.5px] leading-snug text-ink-soft">Dodaj pierwszą rzecz — zobaczą ją sąsiedzi.</p>
              </div>
              <Link
                to="/add/product"
                className="flex min-h-11 flex-none items-center rounded-full bg-primary px-4.5 text-sm font-extrabold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                + Dodaj rzecz
              </Link>
            </section>
          )
        }
      />

      <div className="mt-7">
        {!hasGroups && !hintCreateGroupDismissed && (
          <HintCard
            icon={<CalendarPlusIcon c="currentColor" />}
            title="Załóż grupę"
            description="Zbierz znajomych lub rodziny i ustal pierwsze spotkanie — bez zakładania organizacji."
            ctaLabel="Zacznijmy →"
            ctaTo={viewPath("groups/new")}
            onDismiss={dismissCreateGroupHint}
          />
        )}

        {hasGroups && organizationSlug === null && !hintCreateOrgDismissed && (
          <HintCard
            icon={<BuildingIcon c="currentColor" />}
            title="Stwórz wizytówkę"
            description="Publiczna strona z własnym adresem dla Twoich grup."
            ctaLabel="Przejdź →"
            ctaTo="/organization"
            onDismiss={dismissCreateOrgHint}
          />
        )}

        {hasGroups && organizationSlug !== null && !hintOrgPolishDismissed && (
          <HintCard
            icon={<BuildingIcon c="currentColor" />}
            title="Dopracuj stronę organizacji"
            description="Wybierz układ i kolory swojej strony — zobaczą je odwiedzający."
            ctaLabel="Przejdź →"
            ctaTo={designPath(organizationSlug)}
            onDismiss={dismissOrgPolishHint}
          />
        )}

        {hasGroups && myGroups.every((g) => !g.term_count) && !hintOrgFirstTermDismissed && (
          <HintCard
            icon={<CalendarPlusIcon c="currentColor" />}
            title="Dodaj swój pierwszy termin"
            description="Ustal pierwsze spotkanie w swojej grupie."
            ctaLabel="Dodaj termin →"
            onCtaClick={openFirstTermStepper}
            onDismiss={dismissOrgFirstTermHint}
          />
        )}
      </div>
    </>
  );
}
