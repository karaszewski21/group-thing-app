import { ClampedText } from "../../../components/shared/ClampedText";
import { SectionHeading } from "../../../components/shared/SectionHeading";
import { RichText } from "../../../components/shared/RichText";
import { EditableAbout } from "../../owner-page/EditableText";
import type { BlockProps, OrganizerPageData } from "../layouts/types";

// eslint-disable-next-line react-refresh/only-export-components -- the renderer reads each block's isEmpty next to it
export function isAboutEmpty(data: OrganizerPageData): boolean {
  return !data.organization.description?.trim();
}

/** The organization's description with its formatting (`RichText`), its
 * first four lines with "Czytaj więcej" when it is longer. `on-primary` is for the
 * primary-colored LINKS page. The owner edits it in a sheet (the pencil), or adds
 * one ("Dodaj opis") when there is none. */
export function AboutBlock({ data, variant }: BlockProps) {
  const onPrimary = variant === "on-primary";

  return (
    <section aria-labelledby="organizer-about" className={`px-6 pt-6 ${onPrimary ? "text-center" : ""}`}>
      <SectionHeading id="organizer-about" onPrimary={onPrimary} className={onPrimary ? "justify-center" : ""}>
        O nas
      </SectionHeading>
      <EditableAbout value={data.organization.description}>
        <ClampedText
          fadeTo={onPrimary ? "to-primary" : "to-cream"}
          buttonClassName={onPrimary ? "bg-paper text-ink" : undefined}
        >
          <RichText
            text={data.organization.description ?? ""}
            className={`text-[15px] ${onPrimary ? "text-on-primary" : "text-ink-soft"}`}
          />
        </ClampedText>
      </EditableAbout>
    </section>
  );
}
