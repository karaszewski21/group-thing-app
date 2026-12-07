"use client";

import { useMyProfile } from "../../hooks/useMyProfile";
import { usePartyProfile } from "../../hooks/usePartyProfile";
import { notFound } from "../../routing/navigation";
import { OrganizerThemeScope } from "../../theme/OrganizerThemeScope";
import { ProfileLayoutRenderer } from "./layouts/ProfileLayoutRenderer";
import { PartyProfileLoadError, PartyProfilePageContext } from "./PartyProfileContext";
import { PartyProfileColumn, PartyProfileSkeleton } from "./PartyProfileSkeleton";
import { ProfileOwnerPage } from "./ProfileOwnerPage";
import { resolvePartyProfileView } from "./partyProfileViewState";

/** `/:partyId`: a person's public profile in the layout and colors they
 * chose. Shows exactly one screen per `resolvePartyProfileView` state and
 * gives the layout's blocks their data through `PartyProfilePageContext`.
 * It stays the person's page when they also own an Organization. The
 * person themself gets their own controls on it (`ProfileOwnerPage`) once
 * their own profile has loaded. */
export function PartyProfilePage({ partyId }: { partyId: string }) {
  const profile = usePartyProfile(partyId);
  const view = resolvePartyProfileView(profile);
  const isMe = view.kind === "content" && view.profile.is_me;
  // Re-read while photos await moderation, so their badges clear on their own.
  const me = useMyProfile({ enabled: isMe, pollPendingMedia: true });
  switch (view.kind) {
    case "loading":
      return <PartyProfileSkeleton />;
    case "notFound":
      return notFound();
    case "error":
      throw new PartyProfileLoadError(view.message);
    case "content": {
      const page = (layoutKey: string) => (
        <PartyProfileColumn>
          <ProfileLayoutRenderer layoutKey={layoutKey} />
        </PartyProfileColumn>
      );
      return (
        <PartyProfilePageContext.Provider
          value={{ profile: view.profile, hasTerms: view.hasTerms, hasItems: view.hasItems }}
        >
          {isMe && me.data ? (
            <ProfileOwnerPage me={me.data}>{page(view.profile.page_layout)}</ProfileOwnerPage>
          ) : (
            <OrganizerThemeScope theme={view.profile}>{page(view.profile.page_layout)}</OrganizerThemeScope>
          )}
        </PartyProfilePageContext.Provider>
      );
    }
  }
}
