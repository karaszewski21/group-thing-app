"use client";

import { useEffect, useState } from "react";
import { ItemTileBadges } from "../../../components/shared/ItemTileBadges";
import { TrashIcon } from "../../../components/shared/appIcons";
import { Link, useAppSearchParams } from "../../../routing/navigation";
import { ABOUT_POINTS_PATH } from "../../../routing/paths";
import dayjs from "../../../utils/dayjs";
import { CONDITION_LABELS } from "../../../utils/productCategory";
import { useItemPage } from "../ItemPageContext";
import {
  DESCRIPTION_FAILED_PARAM,
  MAX_PRODUCT_PHOTOS,
  NO_CATEGORY_LABEL,
  PHOTOS_FAILED_PARAM,
} from "../itemPageShared";
import { ItemStatusPill } from "./ItemStatus";

/** The top of the sheet: the create-page notice, the deleted banner, the
 * listing badges (the owner's „⭐ Wyróżnione”, "Chcę oddać" / "Chcę się
 * zamienić", the reservation, „Twoja propozycja” and the pending swap
 * proposals count, the owner's "Prywatny", a bare "Dostępna"
 * status), the category with the condition, the name and, for a POINTS
 * listing, its price with what the points are. */
export function ItemHeader() {
  const { item, actions, view, statusAsPill } = useItemPage();
  const mode = view.kind === "hidden" ? null : (actions.data?.mode ?? null);
  const featured = view.kind === "loading" || view.kind === "hidden" ? false : (actions.data?.is_featured ?? false);
  const shown = view.kind !== "loading" && view.kind !== "hidden";
  const reservation = shown ? (actions.data?.reservation ?? null) : null;
  const pendingProposals = shown ? (actions.data?.pending_proposals ?? 0) : 0;
  const proposedByMe = shown && (actions.data?.my_proposal ?? null) !== null;
  const isPrivate = view.kind === "own" && view.visibility === "PRIVATE";
  const pointsPrice = mode === "POINTS" ? (actions.data?.points_price ?? null) : null;
  return (
    <>
      <FailedPhotosNotice />
      {item.deleted_at !== null && (
        <div role="status" className="mb-4 rounded-2xl bg-danger-soft p-3.75 text-danger">
          <p className="flex items-center gap-1.5 text-[13.5px] font-extrabold">
            <TrashIcon /> Rzecz usunięta
          </p>
          <p className="mt-0.5 text-[12.5px]">{`Ta rzecz została usunięta ${dayjs(item.deleted_at).format("DD.MM.YYYY")}.`}</p>
        </div>
      )}
      {(mode || featured || reservation || pendingProposals > 0 || proposedByMe || isPrivate || statusAsPill) && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1">
          <ItemTileBadges
            featured={featured}
            modes={mode ? [mode] : []}
            reservation={reservation}
            pendingProposals={pendingProposals}
            proposedByMe={proposedByMe}
            size="md"
          />
          {isPrivate && (
            <>
              {" "}
              <span className="rounded-full bg-cream px-2.5 py-1 text-xs font-extrabold text-ink">🔒 Prywatny</span>
            </>
          )}
          {statusAsPill && <ItemStatusPill status={item.status} />}
        </div>
      )}
      <p className="text-sm text-ink-soft">
        {`${item.category_name ?? NO_CATEGORY_LABEL} · Stan: ${CONDITION_LABELS[item.condition]}`}
      </p>
      <h2 className="mt-1 font-serif text-[30px] leading-[1.06] font-extrabold tracking-tight wrap-break-word text-ink @4xl:text-[38px]">
        {item.name}
      </h2>
      {pointsPrice !== null && (
        <div className="mt-3 rounded-2xl border border-line bg-cream px-3.5 py-3">
          <p>
            <span className="block text-[12.5px] text-ink-soft">Cena</span>{" "}
            <b className="font-serif text-[28px] leading-tight font-extrabold text-ink">{`${pointsPrice} pkt`}</b>
          </p>
          <p className="mt-1 text-[13px] leading-normal text-ink-soft">
            Punkty to nie pieniądze. Zbierasz je, gdy oddajesz rzeczy, wymieniasz się i przychodzisz na spotkania.{" "}
            <Link
              to={ABOUT_POINTS_PATH}
              className="rounded-sm font-bold text-primary-fg underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              Co to są punkty?
            </Link>
          </p>
        </div>
      )}
    </>
  );
}

/** Shown right after `/add/product` when some photos or the description were
 * refused (`?photosFailed=N`, `?descriptionFailed=1`). The params are dropped
 * from the address at once; the notice stays for this page view. */
export function FailedPhotosNotice() {
  const [searchParams, setSearchParams] = useAppSearchParams();
  const [notice] = useState(() => ({
    failedPhotos: Number(searchParams.get(PHOTOS_FAILED_PARAM)) || 0,
    failedDescription: searchParams.get(DESCRIPTION_FAILED_PARAM) === "1",
  }));
  const arrived = searchParams.has(PHOTOS_FAILED_PARAM) || searchParams.has(DESCRIPTION_FAILED_PARAM);

  useEffect(() => {
    if (!arrived) return;
    setSearchParams(
      (current) => {
        current.delete(PHOTOS_FAILED_PARAM);
        current.delete(DESCRIPTION_FAILED_PARAM);
        return current;
      },
      { replace: true },
    );
  }, [arrived, setSearchParams]);

  if (notice.failedPhotos <= 0 && !notice.failedDescription) return null;
  return (
    <div role="status" className="mb-3 rounded-[14px] border border-line bg-cream px-3.5 py-2.5 text-[12.5px] text-ink">
      {notice.failedPhotos > 0 && (
        <p>
          {`Rzecz została dodana, ale nie udało się dodać części zdjęć (${notice.failedPhotos}). ` +
            `Mogły się powtarzać albo przekroczyć limit ${MAX_PRODUCT_PHOTOS} zdjęć produktu — możesz je poprawić w edycji.`}
        </p>
      )}
      {notice.failedDescription && (
        <p>Rzecz została dodana, ale nie udało się zapisać opisu — możesz go dodać w edycji.</p>
      )}
    </div>
  );
}
