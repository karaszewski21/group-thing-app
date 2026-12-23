import { ChevronRight } from "lucide-react";
import { useMyPoints } from "../../hooks/useMyPoints";
import { Link } from "../../routing/navigation";
import { ABOUT_POINTS_PATH } from "../../routing/paths";
import { useAppData } from "../panel/appDataStore";
import { initialsOf } from "./initials";
import { FOCUS_RING } from "./accountPageStyles";

const TILE = "flex min-h-[76px] flex-col items-center justify-center rounded-[18px]";
const VALUE = "font-serif text-[26px] leading-tight font-extrabold text-ink";

/** Konto's top card: who is logged in and their points and reputation. The
 * name links the own profile page; an Organization's owner has the
 * Organization's card under Profil instead, so for them it is plain text. */
export function AccountHeaderCard() {
  const { profile, organizationSlug } = useAppData();
  const { data: points } = useMyPoints();

  if (!profile) return null;

  const person = (
    <>
      <span
        aria-hidden="true"
        className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-full bg-primary-soft font-serif text-[18px] font-extrabold text-primary-fg"
      >
        {initialsOf(profile.display_name)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[17px] font-extrabold">{profile.display_name}</span>
        <span className="text-[13.5px] text-ink-soft">
          {organizationSlug === null ? "Mój profil · zobacz stronę" : "Twoje konto"}
        </span>
      </span>
    </>
  );

  return (
    <div className="flex flex-col gap-3.5 rounded-3xl border border-line bg-paper p-4">
      {organizationSlug === null ? (
        <Link
          to={`/${profile.party_id}`}
          aria-label={`Mój profil: ${profile.display_name}`}
          className={`-m-1 flex min-h-[60px] items-center gap-3 rounded-2xl p-1 text-ink hover:bg-cream ${FOCUS_RING}`}
        >
          {person}
          <ChevronRight aria-hidden="true" className="h-5 w-5 flex-none text-ink-soft" strokeWidth={2.2} />
        </Link>
      ) : (
        <div className="flex min-h-[52px] items-center gap-3 text-ink">{person}</div>
      )}
      <Link
        to={ABOUT_POINTS_PATH}
        aria-label={`Moje punkty: ${points?.balance ?? "–"} punktów, ${points?.reputation ?? "–"} reputacji`}
        className={`grid grid-cols-2 gap-2.5 rounded-[18px] ${FOCUS_RING}`}
      >
        <span className={`${TILE} bg-[#fff1e6]`}>
          <b className={VALUE}>{points?.balance ?? "–"}</b>{" "}
          <span className="text-[13px] font-extrabold text-[#8a3704]">punktów</span>
        </span>
        <span className={`${TILE} bg-cream`}>
          <b className={VALUE}>{points?.reputation ?? "–"}</b>{" "}
          <span className="text-[13px] font-extrabold text-ink-soft">reputacji</span>
        </span>
      </Link>
    </div>
  );
}
