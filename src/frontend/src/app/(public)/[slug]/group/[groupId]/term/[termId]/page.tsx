import type { Metadata } from "next";
import { BookingLayout } from "../../../../../../../components/shared/BookingLayout";
import { getPublicCircleOnServer } from "../../../../../../../api/server";
import { TermAttendees } from "../../../../../../../features/terms/blocks/TermAttendees";
import { TermChats } from "../../../../../../../features/terms/blocks/TermChats";
import { TermDescription } from "../../../../../../../features/terms/blocks/TermDescription";
import { TermHeader } from "../../../../../../../features/terms/blocks/TermHeader";
import { TermInfo } from "../../../../../../../features/terms/blocks/TermInfo";
import { TermLocation } from "../../../../../../../features/terms/blocks/TermLocation";
import { TermNeededItems } from "../../../../../../../features/terms/blocks/TermNeededItems";
import { TermSceneHint } from "../../../../../../../features/terms/blocks/TermSceneHint";
import { TermShowcase } from "../../../../../../../features/terms/blocks/TermShowcase";
import { TermSignUp } from "../../../../../../../features/terms/blocks/TermSignUp";
import { TermPage } from "../../../../../../../features/terms/TermPage";
import { publicHostConfig } from "../../../../../../../lib/publicHostServer";
import { termMetadata, withCanonical } from "../../../../../../../lib/publicMetadata";
import { organizerTermPath } from "../../../../../../../features/organization-public/organizerHelpers";
import { ServerThemeProvider } from "../../../../../../../theme/ServerThemeProvider";

type Props = { params: Promise<{ groupId: string; termId: string }> };

async function loadCircle(params: Props["params"]) {
  const { groupId, termId } = await params;
  return getPublicCircleOnServer(groupId, termId);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { groupId, termId } = await params;
  const circle = await loadCircle(params);
  const organizerSlug = circle?.organizer_slug ?? null;
  return withCanonical(
    termMetadata(circle),
    organizerSlug === null ? null : organizerTermPath(organizerSlug, groupId, termId),
    publicHostConfig(),
  );
}

export default async function Page({ params }: Props) {
  const { groupId, termId } = await params;
  const organization = (await loadCircle(params))?.organization ?? null;
  const page = (
    <TermPage groupId={groupId} termId={termId}>
      <BookingLayout
        hero={<TermShowcase />}
        header={<TermHeader />}
        aside={
          <TermInfo>
            <TermSignUp />
            <TermChats />
          </TermInfo>
        }
        main={
          <>
            <TermSceneHint />
            <TermNeededItems />
            <TermDescription />
            <TermLocation />
            <TermAttendees />
          </>
        }
      />
    </TermPage>
  );
  if (organization === null) return page;
  return <ServerThemeProvider initialTheme={organization}>{page}</ServerThemeProvider>;
}
