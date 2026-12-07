"use client";

import { RichText } from "../../../components/shared/RichText";
import { pluralPl } from "../../../utils/plural";
import { EditableAbout, EditableName } from "../../owner-page/EditableText";
import { usePartyProfilePage } from "../PartyProfileContext";

/** Name, the bio and the listed-items count under the avatar, aligned left
 * (on a wide screen beside it); the person edits the name and the bio in
 * place (✏️). */
export function ProfileIntro() {
  const { profile } = usePartyProfilePage();
  const { owner } = profile;
  const total = profile.counts.GIFT + profile.counts.SWAP;
  return (
    <div className="flex flex-col gap-2 px-4 pt-2.5 lg:-mt-[66px] lg:max-w-[780px] lg:pt-0 lg:pr-7 lg:pl-[196px]">
      <title>{owner.display_name}</title>
      <EditableName value={owner.display_name}>
        <h1 className="font-serif text-[26px] leading-tight font-extrabold text-ink lg:text-4xl">{owner.display_name}</h1>
      </EditableName>
      <EditableAbout value={profile.bio}>
        {profile.bio && (
          <RichText text={profile.bio} className="text-[14px] text-ink-soft lg:text-[16px]" />
        )}
      </EditableAbout>
      <p className="self-start rounded-full bg-stage px-2.5 py-1 text-[12px] font-extrabold text-ink">
        {total} {pluralPl(total, "rzecz", "rzeczy", "rzeczy")} do oddania lub zamiany
      </p>
    </div>
  );
}
