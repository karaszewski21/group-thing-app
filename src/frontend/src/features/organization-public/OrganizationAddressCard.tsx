"use client";

import { useId } from "react";
import { BTN_GHOST, BTN_PRIMARY, BTN_SM } from "../../components/shared/uiStyles";
import { usePublicUrl } from "../../lib/usePublicUrl";
import { usePublicHost } from "../../routing/publicHostContext";
import { hasSubdomain } from "../../routing/subdomains";
import { ShareButton } from "./blocks/ShareButton";
import { displayAddress, useCopyAddress, type CopyStatus } from "./useCopyAddress";

const MAX_LABEL_LENGTH = 63;

/** The live feedback of a "Kopiuj" button. */
export function CopyFeedback({ status }: { status: CopyStatus }) {
  return (
    <p role="status" className="mt-2 empty:hidden">
      {status === "copied" && (
        <span className="inline-block rounded-[10px] bg-accent-soft px-2.5 py-1.5 text-xs font-bold text-accent-fg">
          ✓ Skopiowano
        </span>
      )}
      {status === "failed" && <span className="text-xs font-bold text-danger">Nie udało się skopiować adresu</span>}
    </p>
  );
}

interface OrganizationAddressCardProps {
  slug: string;
  name: string;
}

/** The owner's own page address with "Kopiuj" and "Udostępnij", only with
 * subdomains on. A slug that cannot be a subdomain lives on the base host,
 * and the footnote says why. */
export function OrganizationAddressCard({ slug, name }: OrganizationAddressCardProps) {
  const { config } = usePublicHost();
  const url = usePublicUrl()(`/${slug}`);
  const { status, copy } = useCopyAddress(url);
  const titleId = useId();
  if (!config.enabled) return null;

  let footnote = "Widoczne tylko dla Ciebie.";
  if (!hasSubdomain(slug)) {
    footnote =
      slug.length > MAX_LABEL_LENGTH
        ? `Ta nazwa jest za długa na osobną subdomenę, więc strona działa pod adresem ${config.hostname}.`
        : `Ten adres nie może być osobną subdomeną, więc strona działa pod adresem ${config.hostname}.`;
  }

  return (
    <section aria-labelledby={titleId} className="mb-4 rounded-[22px] border border-line bg-paper p-4">
      <h2 id={titleId} className="text-xs font-extrabold uppercase tracking-[0.04em] text-ink-soft">
        Adres Twojej strony
      </h2>
      <p className="mt-2 break-all rounded-xl bg-cream px-3 py-2 text-sm font-bold text-ink">{displayAddress(url)}</p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={() => void copy()} className={`${BTN_PRIMARY} ${BTN_SM} min-h-11 flex-1`}>
          Kopiuj
        </button>
        <ShareButton
          slug={slug}
          name={name}
          label="Udostępnij"
          className={`${BTN_GHOST} ${BTN_SM} inline-flex min-h-11 flex-1 items-center justify-center gap-1.5`}
        />
      </div>
      <CopyFeedback status={status} />
      <p className="mt-2 text-xs text-ink-soft">{footnote}</p>
    </section>
  );
}
