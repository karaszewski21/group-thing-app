"use client";

import { useState } from "react";
import type { PublicCover, PublicMedia } from "../../api/media";
import type { OwnerItemsPageResponse } from "../../api/ownerItems";
import { usePublicOrganization } from "../../hooks/usePublicOrganization";
import { Link } from "../../routing/navigation";
import { coverFrameStyle } from "../../utils/coverFrame";
import { Skeleton } from "./Skeleton";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

type Owner = OwnerItemsPageResponse["owner"];

interface OwnerBannerProps {
  name: string;
  to: string;
  backLabel: string;
  logo: PublicMedia | null;
  cover: PublicCover | null;
  round: boolean;
}

/** The owner's banner strip: the cover (else the page color) with the logo,
 * the name and the way back, one link to the owner's page. */
function OwnerBanner({ name, to, backLabel, logo, cover, round }: OwnerBannerProps) {
  const [coverFailed, setCoverFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const showCover = cover !== null && !coverFailed;
  const showLogo = logo !== null && !logoFailed;
  const shape = round ? "rounded-full" : "rounded-2xl";
  return (
    <Link
      to={to}
      className={`relative flex h-[84px] items-center gap-3 overflow-hidden rounded-[22px] px-3.5 no-underline lg:h-24 ${
        showCover ? "text-on-ink" : "bg-primary text-on-primary"
      } ${FOCUS_RING}`}
    >
      {showCover && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- CDN renditions, sized by the server */}
          <img
            src={cover.url}
            alt=""
            onError={() => setCoverFailed(true)}
            style={coverFrameStyle(cover.frame)}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,var(--color-scrim-strong)_0%,var(--color-scrim)_70%,transparent_100%)]" />
        </>
      )}
      <span
        aria-hidden="true"
        className={`relative flex h-[54px] w-[54px] flex-none items-center justify-center overflow-hidden border-[3px] ${
          showCover ? "border-on-ink" : "border-on-primary"
        } bg-primary font-serif text-lg font-extrabold text-on-primary ${shape}`}
      >
        {showLogo ? (
          // eslint-disable-next-line @next/next/no-img-element -- CDN renditions, sized by the server
          <img src={logo.thumb_url} alt="" onError={() => setLogoFailed(true)} className="h-full w-full object-cover" />
        ) : (
          initials(name)
        )}
      </span>
      <span className="relative flex min-w-0 flex-col [text-shadow:0_1px_3px_rgb(0_0_0/0.45)]">
        <span className="truncate font-serif text-[19px] leading-tight font-extrabold">{name}</span>
        <span className="mt-0.5 text-[12.5px] font-extrabold">← {backLabel}</span>
      </span>
    </Link>
  );
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

function OrganizationBanner({ owner, slug }: { owner: Owner; slug: string }) {
  const { data } = usePublicOrganization(slug);
  return (
    <OwnerBanner
      name={data?.name ?? owner.display_name}
      to={`/${slug}`}
      backLabel="Strona organizacji"
      logo={data?.logo ?? null}
      cover={data?.cover ?? null}
      round={false}
    />
  );
}

/** The banner strip while the sub-page loads: the strip's shape with the
 * logo square and the name's two bars. */
export function OwnerPageHeaderSkeleton() {
  return (
    <div className="px-3 pt-3">
      <div className="flex h-[84px] items-center gap-3 rounded-[22px] bg-line/60 px-3.5 lg:h-24">
        <Skeleton className="size-[54px] flex-none rounded-2xl" tone="paper" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-40 rounded-md" tone="paper" />
          <Skeleton className="h-3 w-28 rounded-md" tone="paper" />
        </div>
      </div>
    </div>
  );
}

/** A sub-page's heading row while it loads: the known title and a bar where
 * the count goes. */
export function OwnerPageTitleSkeleton({ title }: { title: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 pt-5">
      <span className="font-serif text-[26px] leading-tight font-extrabold text-ink">{title}</span>
      <Skeleton className="h-3.5 w-28 rounded-md" />
    </div>
  );
}

/** The top of the owner's sub-pages (groups, a group, meetings, items): the
 * Organization's banner strip with its logo and name, or a person's name on
 * the page color, linking back to the owner's page. */
export function OwnerPageHeader({ owner }: { owner: Owner }) {
  return (
    <div className="px-3 pt-3">
      {owner.slug ? (
        <OrganizationBanner owner={owner} slug={owner.slug} />
      ) : (
        <OwnerBanner
          name={owner.display_name}
          to={`/${owner.party_id}`}
          backLabel="Profil"
          logo={null}
          cover={null}
          round
        />
      )}
    </div>
  );
}
