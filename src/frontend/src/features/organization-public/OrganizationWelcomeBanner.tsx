"use client";

import { useEffect, useState } from "react";
import { BTN_PRIMARY, BTN_SM } from "../../components/shared/uiStyles";
import { usePublicUrl } from "../../lib/usePublicUrl";
import { useAppSearchParams } from "../../routing/navigation";
import { CopyFeedback } from "./OrganizationAddressCard";
import { displayAddress, useCopyAddress } from "./useCopyAddress";

const WELCOME_PARAM = "welcome";

/** Greets the owner right after founding (`?welcome=1`, set by
 * `/organization`) with the page's address. The param is dropped from the
 * address at once; the banner stays for this page view. */
export function OrganizationWelcomeBanner({ slug }: { slug: string }) {
  const [searchParams, setSearchParams] = useAppSearchParams();
  const [shown] = useState(() => searchParams.get(WELCOME_PARAM) === "1");
  const url = usePublicUrl()(`/${slug}`);
  const { status, copy } = useCopyAddress(url);
  const arrived = searchParams.has(WELCOME_PARAM);

  useEffect(() => {
    if (!arrived) return;
    setSearchParams(
      (current) => {
        current.delete(WELCOME_PARAM);
        return current;
      },
      { replace: true },
    );
  }, [arrived, setSearchParams]);

  if (!shown) return null;
  return (
    <section aria-label="Twoja organizacja jest gotowa" className="mb-4 rounded-[22px] border border-line bg-primary-soft p-4">
      <h2 className="text-[15px] font-black text-ink">🎉 Twoja organizacja jest gotowa</h2>
      <p className="mt-1.5 text-sm text-ink">Ma własny adres — możesz go wysłać rodzicom albo wkleić na plakat.</p>
      <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-paper py-1.5 pl-3 pr-1.5">
        <span className="min-w-0 flex-1 break-all text-sm font-bold text-ink">{displayAddress(url)}</span>
        <button type="button" onClick={() => void copy()} className={`${BTN_PRIMARY} ${BTN_SM} min-h-11 shrink-0`}>
          Kopiuj
        </button>
      </div>
      <CopyFeedback status={status} />
    </section>
  );
}
