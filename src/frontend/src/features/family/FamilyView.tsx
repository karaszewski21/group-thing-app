import { CalendarDays, House, Pencil, Trash2 } from "lucide-react";
import { Link, useAppSearch, useAppSearchParams } from "../../routing/navigation";
import type { GuardianResponse } from "../../api/families";
import { approxAge, formatApproxAge } from "../../utils/age";
import { familyMemberEditPath, viewPath } from "../../routing/paths";
import { isSafeReturnPath } from "../../utils/url";
import { pluralPl } from "../../utils/plural";
import { useAppData } from "../panel/appDataStore";
import { AccountEmptyState, AccountSubPageHeader } from "../account/AccountSubPageHeader";
import { ACCOUNT_GHOST_BUTTON, ACCOUNT_ICON_BUTTON, ACCOUNT_PRIMARY_BUTTON } from "../account/accountPageStyles";

const INTRO = "Twoja rodzina — razem zapisujecie się na zajęcia i spotkania.";

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

/** The add-member page with the role picked and `?returnTo=` kept. */
function addMemberPath(search: string, role: GuardianResponse["role_type"]): string {
  const params = new URLSearchParams(search);
  params.set("role", role);
  return `${viewPath("family/members/new")}?${params.toString()}`;
}

/** Shown when the person came from a term to sign up a child: the way back
 * stays at the top of the page. */
function ReturnToTermBanner() {
  const [searchParams] = useAppSearchParams();
  const returnTo = searchParams.get("returnTo");
  if (!isSafeReturnPath(returnTo)) return null;
  return (
    <section
      aria-label="Zapis na termin"
      className="mb-3.5 flex flex-col gap-2.5 rounded-[20px] border border-[#d5e3a6] bg-accent-soft p-3.5"
    >
      <p className="flex items-center gap-2 text-[13px] font-extrabold text-accent-fg">
        <CalendarDays aria-hidden="true" className="h-4 w-4" strokeWidth={2.2} />
        Zapisujesz się na termin
      </p>
      <p className="text-[14px] leading-snug text-ink">Dodaj dziecko, a potem wróć i wybierz, kto przyjdzie.</p>
      <Link to={returnTo} className={`${ACCOUNT_GHOST_BUTTON} self-start`}>
        ‹ Wróć do terminu
      </Link>
    </section>
  );
}

function roleLine(g: GuardianResponse, selfPartyId: string): string {
  if (g.party_id === selfPartyId) return "Ty · opiekun";
  if (g.role_type !== "CHILD") return "Opiekun";
  if (g.birth_year === null) return "Dziecko · bez roku urodzenia";
  return `Dziecko · rocznik ${g.birth_year} · ${formatApproxAge(approxAge(g.birth_year))}`;
}

/** `/family` ("Mój dom"): the caller's family in one card — its name, its
 * members with their role and age, and adding a child or a guardian (own
 * pages, the role picked on the way). A `?returnTo=` term link is carried
 * to those pages and back, and offered at the top. */
export function FamilyView() {
  const { profile, family, guardians, familyMemberError, busy, handleRemoveFamilyMember } = useAppData();
  const search = useAppSearch();

  if (!profile) return null;

  return (
    <div>
      <AccountSubPageHeader title="Mój dom" intro={INTRO} />
      <ReturnToTermBanner />
      {family === null ? (
        <AccountEmptyState
          icon={<House className="h-[30px] w-[30px]" strokeWidth={2.2} />}
          tone="primary"
          title="Nie masz jeszcze rodziny"
          text="Załóż rodzinę, żeby dodać opiekunów i dzieci i razem zapisywać się na zajęcia."
        >
          <Link to={`${viewPath("family/new")}${search}`} className={ACCOUNT_PRIMARY_BUTTON}>
            Załóż rodzinę
          </Link>
        </AccountEmptyState>
      ) : (
        <section aria-labelledby="family-name" className="overflow-hidden rounded-[22px] border border-line bg-paper">
          <div className="flex items-center gap-3 border-b border-line bg-cream py-3.5 pr-1.5 pl-3.5">
            <span
              aria-hidden="true"
              className="flex h-[46px] w-[46px] flex-none items-center justify-center rounded-[14px] bg-primary text-on-primary"
            >
              <House className="h-[22px] w-[22px]" strokeWidth={2.2} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <h2 id="family-name" className="font-serif text-[19px] font-extrabold wrap-break-word text-ink">
                {family.name}
              </h2>
              <p className="text-[13.5px] text-ink-soft">
                {guardians.length} {pluralPl(guardians.length, "osoba", "osoby", "osób")}
              </p>
            </div>
            <Link
              to={`${viewPath("family/edit")}${search}`}
              aria-label="Zmień nazwę rodziny"
              className={`${ACCOUNT_ICON_BUTTON} bg-primary-soft text-primary-fg`}
            >
              <Pencil aria-hidden="true" className="h-4 w-4" strokeWidth={2.2} />
            </Link>
          </div>
          {guardians.length === 0 ? (
            <p className="px-4 py-6 text-center text-[14px] text-ink-soft">Nie masz jeszcze żadnych członków rodziny.</p>
          ) : (
            <ul aria-label="Członkowie rodziny">
              {guardians.map((g) => {
                const isSelf = g.party_id === profile.party_id;
                const avatar = isSelf
                  ? "bg-primary text-on-primary"
                  : g.role_type === "CHILD"
                    ? "bg-accent-soft text-accent-fg"
                    : "bg-primary-soft text-primary-fg";
                return (
                  <li
                    key={g.family_membership_id}
                    className="flex items-center gap-3 border-t border-line py-3 pr-1.5 pl-3.5 first:border-t-0"
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full text-[15px] font-extrabold ${avatar}`}
                    >
                      {initialsOf(g.display_name)}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <h3 className="text-base font-extrabold wrap-break-word text-ink">{g.display_name}</h3>
                      <p className="text-[13.5px] text-ink-soft">{roleLine(g, profile.party_id)}</p>
                    </div>
                    {g.role_type === "CHILD" && (
                      <Link
                        to={`${familyMemberEditPath(g.family_membership_id)}${search}`}
                        aria-label={`Edytuj członka rodziny ${g.display_name}`}
                        className={ACCOUNT_ICON_BUTTON}
                      >
                        <Pencil aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.2} />
                      </Link>
                    )}
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveFamilyMember(g)}
                        disabled={busy}
                        aria-label={`Usuń członka rodziny ${g.display_name}`}
                        className={`${ACCOUNT_ICON_BUTTON} hover:bg-danger-soft hover:text-danger`}
                      >
                        <Trash2 aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.2} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {familyMemberError && (
            <p role="alert" className="px-4 pb-2 text-[12.5px] font-semibold text-danger">
              {familyMemberError}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 border-t border-line px-3.5 pt-3 pb-3.5">
            <Link to={addMemberPath(search, "CHILD")} className={ACCOUNT_GHOST_BUTTON}>
              + Dziecko
            </Link>
            <Link to={addMemberPath(search, "GUARDIAN")} className={ACCOUNT_GHOST_BUTTON}>
              + Opiekun
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
