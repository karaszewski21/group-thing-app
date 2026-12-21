import type { Metadata } from "next";
import { getPublicOrganizationOnServer } from "../../../../api/server";
import { PublicOrganizationPage } from "../../../../features/organization-public/PublicOrganizationPage";
import { PartyProfilePage } from "../../../../features/profile-public/PartyProfilePage";
import { publicHostConfig } from "../../../../lib/publicHostServer";
import { organizationMetadata, withCanonical } from "../../../../lib/publicMetadata";
import { isPartyId } from "../../../../routing/paths";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const organization = await getPublicOrganizationOnServer((await params).slug);
  return withCanonical(
    organizationMetadata(organization),
    organization === null ? null : `/${organization.slug}`,
    publicHostConfig(),
  );
}

/** `/:slug`: a party id opens the person's profile, anything else the
 * Organization's page; each renders the blocks of its own layout. Keyed on
 * the segment, so moving between two pages starts afresh. */
export default async function Page({ params }: Props) {
  const { slug } = await params;
  if (!isPartyId(slug)) return <PublicOrganizationPage key={slug} slug={slug} />;
  return <PartyProfilePage key={slug} partyId={slug} />;
}
