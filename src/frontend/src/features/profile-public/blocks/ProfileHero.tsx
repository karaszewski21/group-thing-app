"use client";

import { familyInitials, familyTone } from "../../../components/shared/Avatar";
import { coverFrameStyle } from "../../../utils/coverFrame";
import { DesignButton } from "../../owner-page/DesignSheet";
import { PhotoSlotButton } from "../../owner-page/PhotoSlotButton";
import { SafeImage } from "../../product/ItemGallery";
import { usePartyProfilePage } from "../PartyProfileContext";
import { BackButton } from "../PartyProfileSkeleton";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const PILL = `flex min-h-10 items-center rounded-full bg-paper/95 px-3.5 text-[13.5px] font-extrabold text-ink shadow-md hover:bg-paper ${FOCUS_RING}`;

/** The banner (the cover photo, else the page's colors) as a rounded card
 * with "Wróć" and, for the person themself, 🎨 "Zmień design" beside it
 * (top left) and 📷 "Zmień baner" top right, and the avatar (else
 * initials, with the person's own 📷) overlapping its lower-left edge. */
export function ProfileHero() {
  const { profile } = usePartyProfilePage();
  const name = profile.owner.display_name;
  return (
    <div className="px-3 pt-2.5">
      <div className="relative h-[150px] overflow-hidden rounded-[22px] lg:aspect-[366/150] lg:h-auto lg:rounded-[28px] bg-gradient-to-br from-primary from-45% to-accent">
        {profile.cover && (
          <SafeImage
            src={profile.cover.url}
            alt=""
            className="absolute inset-0 block h-full w-full"
            style={coverFrameStyle(profile.cover.frame)}
            placeholderSize={32}
          />
        )}
        <div className="absolute top-2.5 left-2.5 z-[2] flex items-center gap-2 lg:top-4 lg:left-4">
          <BackButton className={`gap-1.5 ${PILL}`} />
          <DesignButton className="relative" />
        </div>
        <PhotoSlotButton kind="COVER" look="pill" className="absolute top-2.5 right-2.5 lg:top-4 lg:right-4" />
      </div>
      <div className="relative z-[1] -mt-[46px] ml-3.5 w-fit lg:-mt-[70px] lg:ml-7">
        {profile.avatar ? (
          <SafeImage
            src={profile.avatar.thumb_url}
            alt=""
            className="block size-[92px] shrink-0 rounded-full border-4 border-paper object-cover lg:size-[140px] lg:border-[5px]"
            placeholderSize={28}
          />
        ) : (
          <span
            aria-hidden="true"
            className={`flex size-[92px] shrink-0 items-center justify-center rounded-full border-4 border-paper font-serif text-[28px] font-extrabold text-ink lg:size-[140px] lg:border-[5px] lg:text-[44px] ${familyTone(name)}`}
          >
            {familyInitials(name)}
          </span>
        )}
        <PhotoSlotButton kind="AVATAR" look="badge" className="absolute -right-1 -bottom-0.5" />
      </div>
    </div>
  );
}
