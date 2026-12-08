"use client";

import { useMyProfile } from "../../hooks/useMyProfile";
import { usePartyProfile } from "../../hooks/usePartyProfile";
import { Navigate, notFound, useAppSearch } from "../../routing/navigation";
import { OrganizerThemeScope } from "../../theme/OrganizerThemeScope";
import { ProfileLayoutRenderer } from "./layouts/ProfileLayoutRenderer";
import { PartyProfileLoadError, PartyProfilePageContext } from "./PartyProfileContext";
import { PartyProfileColumn, PartyProfileSkeleton } from "./PartyProfileSkeleton";
import { ProfileOwnerPage } from "./ProfileOwnerPage";
import { resolvePartyProfileView } from "./partyProfileViewState";

/** `/:partyId`: a person's public profile in the layout and colors they
 * chose. Shows exactly one screen per `resolvePartyProfileView` state and
 * gives the layout's blocks their data through `PartyProfilePageContext`.
 * Visitors of a person who owns an Organization are redirected to it; the
 * person themself stays and gets their own controls (`ProfileOwnerPage`)
 * once their own profile has loaded. */
export function PartyProfilePage({ partyId }: { partyId: string }) {
  const profile = usePartyProfile(partyId);
  const search = useAppSearch();
  const view = resolvePartyProfileView({ ...profile, search });
  const isMe = view.kind === "content" && view.profile.is_me;
  // Re-read while photos await moderation, so their badges clear on their own.
  const me = useMyProfile({ enabled: isMe, pollPendingMedia: true });
  switch (view.kind) {
    case "loading":
      return <PartyProfileSkeleton />;
    case "redirect":
      return (
        <>
          <PartyProfileSkeleton />
          <Navigate to={view.to} replace />
        </>
      );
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
