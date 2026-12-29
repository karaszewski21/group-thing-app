import { useState } from "react";
import type { PublicMedia } from "../../../api/media";
import { familyInitials } from "../../../components/shared/Avatar";
import { coverFrameStyle } from "../../../utils/coverFrame";
import { isValidImageUrl } from "../../../utils/url";
import { DesignButton } from "../../owner-page/DesignSheet";
import { EditableName } from "../../owner-page/EditableText";
import { PhotoSlotButton } from "../../owner-page/PhotoSlotButton";
import type { BlockProps } from "../layouts/types";
import { ShareButton } from "./ShareButton";

// Over a photo the name sits in the bottom third, which this fade keeps at the
// strong scrim (4.5:1 for on-ink text on any image); the top stays clear.
const COVER_SCRIM =
  "absolute inset-0 bg-gradient-to-b from-transparent from-10% via-scrim via-40% to-scrim-strong to-70%";
// LINKS: the same strong scrim, then a fade into the page color.
const CENTERED_SCRIM =
  "absolute inset-0 bg-gradient-to-b from-scrim from-0% via-scrim-strong via-75% to-primary to-100%";
// On a wide screen each banner keeps its phone proportions, so the photo
// shows the same crop; the logo grows with it.
// The logo on a wide screen.
const LOGO_WIDE = "lg:h-28 lg:w-28 lg:rounded-[28px] lg:border-[5px]";
// Without a photo, the banner is the page's own colors.
const COLOR_BAND = "bg-gradient-to-br from-primary from-45% to-accent";

/** Whether an image URL can be shown: valid and not failed to load. */
function useImage(src: string | undefined) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const shown = src !== undefined && src !== failedSrc && isValidImageUrl(src);
  return { shown, onError: () => setFailedSrc(src ?? null) };
}

/** The logo thumbnail, or the initials when there is none or it fails, with
 * the owner's 📷 on its corner. `className` carries the size, radius and ring. */
function HeroLogo({
  logo,
  initials,
  className,
  initialsClassName,
  placement = "",
}: {
  logo: PublicMedia | null;
  initials: string;
  className: string;
  initialsClassName: string;
  placement?: string;
}) {
  const image = useImage(logo?.thumb_url);
  return (
    <span className={`relative inline-flex shrink-0 ${placement}`}>
      {logo && image.shown ? (
        <img
          src={logo.thumb_url}
          alt=""
          referrerPolicy="no-referrer"
          onError={image.onError}
          className={`${className} bg-paper object-cover`}
        />
      ) : (
        <span aria-hidden="true" className={`${className} flex items-center justify-center ${initialsClassName}`}>
          {initials}
        </span>
      )}
      <PhotoSlotButton kind="LOGO" look="badge" className="absolute -right-1.5 -bottom-1" />
    </span>
  );
}

/** Organization name and logo (or initials). `cover` is a
 * rounded banner card (the cover photo over a strong scrim, else the page's
 * colors) with the logo and name in its lower corner; `centered` is the LINKS
 * hero on the primary page, its banner fading into that color; `compact` is a
 * rounded banner strip that the logo and name overlap, with the share action.
 * On every banner the owner's 🎨 "Zmień design" sits top left and 📷 "Zmień
 * baner" top right; 📷 also on the logo, ✏️ next to the name. */
export function HeroBlock({ data, variant }: BlockProps) {
  const { name, slug, logo, cover } = data.organization;
  const initials = familyInitials(name);
  const coverImage = useImage(cover?.url);
  const overCover = cover != null && coverImage.shown;
  const coverPhoto = (className: string) =>
    overCover && (
      <img
        src={cover.url}
        alt=""
        referrerPolicy="no-referrer"
        onError={coverImage.onError}
        style={coverFrameStyle(cover.frame)}
        className={className}
      />
    );

  if (variant === "compact") {
    return (
      <header className="px-3 pt-3">
        <div className={`relative h-30 overflow-hidden rounded-[20px] lg:aspect-[366/120] lg:h-auto lg:rounded-[28px] ${overCover ? "bg-primary" : COLOR_BAND}`}>
          {coverPhoto("absolute inset-0 block h-full w-full object-cover")}
          <DesignButton className="absolute top-2.5 left-2.5 lg:top-4 lg:left-4" />
          <PhotoSlotButton kind="COVER" look="pill" className="absolute top-2.5 right-2.5 lg:top-4 lg:right-4" />
        </div>
        <div className="relative flex items-start gap-3 px-1.5 lg:gap-5 lg:px-7">
          <HeroLogo
            logo={logo}
            initials={initials}
            className={`h-19 w-19 rounded-[20px] border-4 border-paper shadow-md ${LOGO_WIDE}`}
            placement="-mt-9 lg:-mt-14"
            initialsClassName="bg-primary font-serif text-2xl font-extrabold text-on-primary lg:text-4xl"
          />
          <div className="min-w-0 flex-1 pt-2 lg:pt-4">
            <EditableName value={name}>
              <h1 className="line-clamp-2 font-serif text-[21px] leading-tight font-extrabold wrap-break-word text-ink lg:text-4xl">
                {name}
              </h1>
            </EditableName>
          </div>
          <ShareButton
            slug={slug}
            name={name}
            label="Udostępnij"
            iconOnly
            className="mt-1.5 flex min-h-[44px] w-11 lg:mt-4 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          />
        </div>
      </header>
    );
  }

  if (variant === "centered") {
    // The LINKS page is the primary color; the banner fades into it under the
    // logo, so the name below it sits on that color either way.
    const textColor = "text-on-primary";
    return (
      <header className="relative px-4 pb-1.5 text-center">
        <div className={`relative -mx-4 h-[170px] overflow-hidden lg:aspect-[390/170] lg:h-auto ${overCover ? "" : "bg-gradient-to-b from-accent/35 to-primary"}`}>
          {overCover && (
            <>
              {coverPhoto("absolute inset-0 h-full w-full object-cover")}
              <span aria-hidden="true" className={CENTERED_SCRIM} />
            </>
          )}
          <DesignButton className="absolute top-2.5 left-2.5 lg:top-4 lg:left-4" />
          <PhotoSlotButton kind="COVER" look="pill" className="absolute top-2.5 right-2.5 lg:top-4 lg:right-4" />
        </div>
        <div className="relative -mt-12 flex flex-col items-center lg:-mt-16">
          <HeroLogo
            logo={logo}
            initials={initials}
            className={`h-24 w-24 rounded-[26px] border-4 lg:h-33 lg:w-33 lg:rounded-[34px] lg:border-[5px] ${overCover ? "border-on-ink" : "border-on-primary"}`}
            initialsClassName="bg-paper font-serif text-3xl font-extrabold text-primary-fg lg:text-[42px]"
          />
          <div className="mt-2">
            <EditableName value={name} className="justify-center" light>
              <h1 className={`font-serif text-2xl font-extrabold tracking-tight lg:text-[38px] ${textColor}`}>{name}</h1>
            </EditableName>
          </div>
        </div>
      </header>
    );
  }

  // Over a photo the palette's on-primary may be dark, so the text and the
  // logo ring switch to the fixed light token over the strong scrim.
  const textColor = overCover ? "text-on-ink" : "text-on-primary";
  const ringColor = overCover ? "border-on-ink" : "border-on-primary";

  return (
    <header className="px-3 pt-3">
      <div
        className={`relative h-[230px] overflow-hidden rounded-3xl lg:aspect-[366/230] lg:h-auto lg:rounded-[28px] ${overCover ? "bg-primary" : COLOR_BAND}`}
      >
        {overCover && (
          <>
            {coverPhoto("absolute inset-0 h-full w-full object-cover")}
            <span aria-hidden="true" className={COVER_SCRIM} />
          </>
        )}
        <DesignButton className="absolute top-2.5 left-2.5 lg:top-4 lg:left-4" />
        <PhotoSlotButton kind="COVER" look="pill" className="absolute top-2.5 right-2.5 lg:top-4 lg:right-4" />
        <div className="absolute inset-x-3.5 bottom-3.5 flex items-end gap-3 lg:inset-x-6 lg:bottom-6 lg:gap-4">
          <HeroLogo
            logo={logo}
            initials={initials}
            className={`h-19 w-19 rounded-[20px] border-4 ${LOGO_WIDE} ${ringColor}`}
            initialsClassName="bg-primary font-serif text-2xl font-extrabold text-on-primary lg:text-4xl"
          />
          <div className="min-w-0 flex-1">
            <EditableName value={name} light>
              <h1 className={`line-clamp-2 font-serif text-[23px] leading-tight font-extrabold wrap-break-word lg:text-[36px] ${textColor}`}>
                {name}
              </h1>
            </EditableName>
          </div>
        </div>
      </div>
    </header>
  );
}
