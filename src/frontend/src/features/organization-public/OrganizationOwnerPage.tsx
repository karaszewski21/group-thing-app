"use client";

import type { MyOrganizationResponse, PublicOrganizationResponse } from "../../api/organizations";
import { familyInitials } from "../../components/shared/Avatar";
import { ToastPill } from "../../components/shared/ToastPill";
import { useToast } from "../../components/shared/useToast";
import { useMediaActions } from "../../hooks/useMediaActions";
import { useMyOrganization } from "../../hooks/useMyOrganization";
import { useOrganizationLayout } from "../../hooks/useOrganizationLayout";
import { useUpdateOrganization } from "../../hooks/useUpdateOrganization";
import type { LayoutOption } from "../editor/LayoutTab";
import { DesignSheet } from "../owner-page/DesignSheet";
import { OwnerPageEditingContext, type OwnerPageEditing } from "../owner-page/ownerPageEditing";
import { useDesignSheet } from "../owner-page/useDesignSheet";
import { isRecommended, LAYOUT_REGISTRY, resolveLayout } from "./layouts/registry";
import { OrganizationAddressCard } from "./OrganizationAddressCard";
import { directoryStatusOf } from "./organizationPageViewState";
import { OrganizationPageView } from "./OrganizationPageView";
import { OrganizationWelcomeBanner } from "./OrganizationWelcomeBanner";

interface OrganizationOwnerPageProps {
  organization: PublicOrganizationResponse;
  owner: MyOrganizationResponse;
}

/** The Organization's page as its owner sees it: the same page with 📷 on
 * the banner and the logo, ✏️ at the name and the description, ＋ and bins
 * in the gallery (all saved at once), and "Zmień design", a sheet with the
 * layouts and colors that the page follows live until it is saved. Above
 * the page: the welcome after founding and the page's address. */
export function OrganizationOwnerPage({ organization, owner: initialOwner }: OrganizationOwnerPageProps) {
  // Re-read while photos await moderation, so their badges clear on their own.
  const owner = useMyOrganization({ pollPendingMedia: true }).data ?? initialOwner;
  const { update } = useUpdateOrganization();
  const actions = useMediaActions({ kind: "organization", organizationId: owner.id });
  const { toast, showToast } = useToast();
  const design = useDesignSheet({
    pageLayout: resolveLayout(owner.page_layout).key,
    theme: {
      palette_preset: owner.palette_preset,
      primary_color: owner.primary_color,
      accent_color: owner.accent_color,
    },
  });
  const layout = resolveLayout(design.current.pageLayout);
  // The same read the page makes, so the "Polecany" badges cost nothing extra.
  const statsRead = useOrganizationLayout(organization.slug, layout.key);
  const statsStatus = directoryStatusOf(statsRead);
  const stats = statsStatus === "ready" ? (statsRead.data?.stats ?? null) : null;
  const layouts: LayoutOption[] = Object.values(LAYOUT_REGISTRY).map((option) => ({
    ...option,
    recommended: isRecommended(option, stats, statsStatus),
  }));

  const editing: OwnerPageEditing = {
    faceKind: "LOGO",
    media: owner.media,
    actions,
    initials: familyInitials(owner.name),
    name: {
      label: "Nazwa organizacji",
      hint: "Adres strony się nie zmienia.",
      editLabel: "Zmień nazwę organizacji",
      save: (name) => update(owner.id, { name }),
    },
    about: {
      label: "O nas",
      placeholder: "Kim jesteście, dla kogo są zajęcia, czego można się spodziewać?",
      addLabel: "Dodaj opis",
      editLabel: "Zmień opis",
      save: (description) => update(owner.id, { description }),
    },
    openDesign: design.openSheet,
    notify: showToast,
  };

  return (
    <OwnerPageEditingContext.Provider value={editing}>
      <OrganizationPageView
        organization={organization}
        layout={layout}
        theme={design.current.theme}
        mode="owner-edit"
        beforePage={
          <>
            <OrganizationWelcomeBanner slug={organization.slug} />
            <OrganizationAddressCard slug={organization.slug} name={owner.name} />
          </>
        }
      >
        {design.open && (
          <DesignSheet
            layouts={layouts}
            value={design.current}
            dirty={design.dirty}
            onChange={design.change}
            onSave={async () => {
              await update(owner.id, design.changes);
              design.close();
              showToast("Zapisano design");
            }}
            onClose={design.close}
          />
        )}
        <ToastPill message={toast} />
      </OrganizationPageView>
    </OwnerPageEditingContext.Provider>
  );
}
