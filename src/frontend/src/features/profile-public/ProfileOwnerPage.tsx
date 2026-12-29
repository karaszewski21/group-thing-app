"use client";

import type { ReactNode } from "react";
import type { MyProfileResponse, UpdateMyProfileAppearanceRequest } from "../../api/people";
import { familyInitials } from "../../components/shared/Avatar";
import { ToastPill } from "../../components/shared/ToastPill";
import { useToast } from "../../components/shared/useToast";
import { useMediaActions } from "../../hooks/useMediaActions";
import { useMyOrganization } from "../../hooks/useMyOrganization";
import { useUpdateMyProfile } from "../../hooks/useUpdateMyProfile";
import { Link } from "../../routing/navigation";
import { designPath } from "../../routing/paths";
import { OrganizerThemeScope } from "../../theme/OrganizerThemeScope";
import type { DraftChanges } from "../editor/draft";
import type { LayoutOption } from "../editor/LayoutTab";
import { LAYOUT_REGISTRY } from "../organization-public/layouts/registry";
import { DesignSheet } from "../owner-page/DesignSheet";
import { OwnerPageEditingContext, type OwnerPageEditing } from "../owner-page/ownerPageEditing";
import { useDesignSheet } from "../owner-page/useDesignSheet";
import { PROFILE_LAYOUT_REGISTRY, resolveProfileLayout } from "./layouts/registry";

const LAYOUTS: LayoutOption[] = Object.values(PROFILE_LAYOUT_REGISTRY);
// Shown locked after the profile's own: what an Organization page can look like.
const ORGANIZATION_LAYOUTS: LayoutOption[] = Object.values(LAYOUT_REGISTRY);
const FOUND_ORGANIZATION_PATH = "/organization";

const NOTE_LINK = "font-extrabold text-accent-fg underline";

/** Where the four locked Organization layouts are: the invite to found
 * one, or for an owner the way to their Organization's own design. */
function LayoutNote({ organizationSlug }: { organizationSlug: string | null }) {
  return organizationSlug ? (
    <p>
      Profil ma jeden układ. Te z kłódką ustawisz na stronie Twojej organizacji —{" "}
      <Link to={designPath(organizationSlug)} className={NOTE_LINK}>
        Design strony organizacji →
      </Link>
    </p>
  ) : (
    <p>
      Profil ma jeden układ. Te z kłódką są dla organizacji: załóż ją, a dostaniesz 4 układy, własną stronę ze
      spotkaniami i grupami, a Twoje zdjęcia przeniesiemy —{" "}
      <Link to={FOUND_ORGANIZATION_PATH} className={NOTE_LINK}>
        Załóż organizację →
      </Link>
    </p>
  );
}

function toAppearanceRequest(changes: DraftChanges): UpdateMyProfileAppearanceRequest {
  const { page_layout, palette_preset, primary_color, accent_color } = changes;
  return { page_layout, palette_preset, primary_color, accent_color };
}

interface ProfileOwnerPageProps {
  me: MyProfileResponse;
  /** The page's blocks; they read the owner's controls from the context. */
  children: ReactNode;
}

// The wide-screen proportions of the banner in `blocks/ProfileHero.tsx`.
const COVER_SHAPES = [{ label: "Profil", ratio: 366 / 150 }];

/** The person's own profile: 📷 on the banner and the avatar, ✏️ at the name
 * and the bio, ＋ and bins in the gallery (all saved at once), and "Zmień
 * design" with the layouts and colors, which the page follows live until
 * they are saved. */
export function ProfileOwnerPage({ me, children }: ProfileOwnerPageProps) {
  const { updateAppearance, updateDetails } = useUpdateMyProfile();
  const myOrganization = useMyOrganization();
  const actions = useMediaActions({ kind: "me" });
  const { toast, showToast } = useToast();
  const design = useDesignSheet({
    pageLayout: resolveProfileLayout(me.page_layout).key,
    theme: { palette_preset: me.palette_preset, primary_color: me.primary_color, accent_color: me.accent_color },
  });

  const organizationSlug = myOrganization.data?.slug ?? null;

  const editing: OwnerPageEditing = {
    faceKind: "AVATAR",
    media: me.media,
    coverShapes: COVER_SHAPES,
    actions,
    initials: familyInitials(me.display_name),
    name: {
      label: "Imię i nazwisko",
      hint: "Widać je na Twoim profilu i przy Twoich rzeczach.",
      editLabel: "Zmień imię i nazwisko",
      // `PATCH /people/me` replaces the bio too, so the stored one goes along.
      save: (display_name) => updateDetails({ display_name, bio: me.bio }),
    },
    about: {
      label: "O mnie",
      placeholder: "Kilka słów o sobie: co oddajesz, czego szukasz?",
      addLabel: "Dodaj kilka słów o sobie",
      editLabel: "Zmień opis",
      save: (bio) => updateAppearance({ bio }),
    },
    openDesign: design.openSheet,
    notify: showToast,
  };

  return (
    <OwnerPageEditingContext.Provider value={editing}>
      <OrganizerThemeScope theme={design.current.theme}>
        {children}
        {design.open && (
          <DesignSheet
            layouts={LAYOUTS}
            layoutNote={<LayoutNote organizationSlug={organizationSlug} />}
            lockedLayouts={{
              layouts: ORGANIZATION_LAYOUTS,
              to: organizationSlug ? designPath(organizationSlug) : FOUND_ORGANIZATION_PATH,
              badge: "dla organizacji",
            }}
            value={design.current}
            dirty={design.dirty}
            onChange={design.change}
            onSave={async () => {
              await updateAppearance(toAppearanceRequest(design.changes));
              design.close();
              showToast("Zapisano design");
            }}
            onClose={design.close}
          />
        )}
        <ToastPill message={toast} />
      </OrganizerThemeScope>
    </OwnerPageEditingContext.Provider>
  );
}
