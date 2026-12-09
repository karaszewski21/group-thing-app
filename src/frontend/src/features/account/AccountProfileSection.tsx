import { ArrowRight, BarChart3, Building2, ChevronRight, Pencil } from "lucide-react";
import { useState } from "react";
import { useMyOrganization } from "../../hooks/useMyOrganization";
import { useUpdateMyProfile } from "../../hooks/useUpdateMyProfile";
import { useUpdateOrganization } from "../../hooks/useUpdateOrganization";
import { Link } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import { TextEditSheet } from "../owner-page/EditableText";
import { useAppData, usePanelReload } from "../panel/appDataStore";

const SECTION_LABEL = "mb-2.5 text-[13px] font-extrabold tracking-[.12em] text-ink-soft uppercase";
const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const CARD = "overflow-hidden rounded-[22px] border border-line bg-paper";
const FOUND_ORGANIZATION_PATH = "/organization";
const MAX_NAME_LENGTH = 255;
const PERSON_NAME_HINT = "Tak widzą Cię inni, gdy przychodzisz jako gość, rezerwujesz albo piszesz w czacie.";
const ORGANIZATION_NAME_HINT = "Widać ją na stronie organizacji i przy jej terminach. Adres strony się nie zmienia.";
const ORGANIZATION_PERKS = ["Własna strona", "Statystyki", "Do 10 grup"];

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

/** A row of the Organization's card: the field's name over its value and a
 * ✏️ that opens the value's sheet. */
function EditRow({ label, value, initials, onClick }: { label: string; value: string; initials?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className={`flex min-h-[72px] w-full items-center gap-3 px-4 py-3 text-left hover:bg-cream ${FOCUS_RING} focus-visible:-outline-offset-2`}
    >
      {initials !== undefined && (
        <span
          aria-hidden="true"
          className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-primary-soft text-[14px] font-extrabold text-primary-fg"
        >
          {initials}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[12.5px] font-extrabold text-ink-soft">{label}</span>
        <span className="truncate text-[16px] font-extrabold text-ink">{value}</span>
      </span>
      <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-primary-soft text-primary-fg">
        <Pencil className="h-4 w-4" strokeWidth={2.2} />
      </span>
    </button>
  );
}

/** Konto's "Profil" section. Without an Organization: the own profile page,
 * and apart from it a card inviting to found one. With one: a single card
 * with the Organization's page, its name and the person's name, the one
 * thing others see of them then (as a guest, a reserver, a chat author),
 * since visitors of the person's profile land on the Organization. Both
 * names open their sheet. */
export function AccountProfileSection() {
  const { profile, organizationSlug } = useAppData();
  const { data: organization } = useMyOrganization();
  const { updateDetails } = useUpdateMyProfile();
  const { update: updateOrganization } = useUpdateOrganization();
  const reloadPanel = usePanelReload();
  const [editing, setEditing] = useState<"person" | "organization" | null>(null);

  if (!profile) return null;

  return (
    <section aria-labelledby="konto-profil" className="mb-6">
      <h2 id="konto-profil" className={SECTION_LABEL}>
        Profil
      </h2>
      {organizationSlug === null ? (
        <div className="flex flex-col gap-3">
          <div className={CARD}>
            <Link
              to={`/${profile.party_id}`}
              aria-label={`Mój profil: ${profile.display_name}`}
              className={`flex min-h-[76px] items-center gap-3 px-4 py-3 text-ink hover:bg-cream ${FOCUS_RING}`}
            >
              <span
                aria-hidden="true"
                className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-primary-soft font-serif text-[17px] font-extrabold text-primary-fg"
              >
                {initialsOf(profile.display_name)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[17px] font-extrabold">{profile.display_name}</span>
                <span className="text-[13.5px] text-ink-soft">Mój profil · zobacz stronę</span>
              </span>
              <ChevronRight aria-hidden="true" className="h-5 w-5 flex-none" strokeWidth={2.2} />
            </Link>
          </div>

          <section aria-labelledby="konto-zaloz-organizacje" className="flex flex-col gap-3 rounded-[22px] border border-[#d5e3a6] bg-accent-soft px-4 py-[18px]">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="flex h-[46px] w-[46px] flex-none items-center justify-center rounded-[14px] bg-accent text-ink">
                <Building2 className="h-6 w-6" strokeWidth={2} />
              </span>
              <h3 id="konto-zaloz-organizacje" className="font-serif text-[19px] leading-tight font-extrabold text-ink">
                Prowadzisz zajęcia, klub albo grupę?
              </h3>
            </div>
            <p className="text-[14.5px] leading-snug text-ink">
              Załóż organizację — dostaniesz własną stronę, podstawowe statystyki i do 10 grup z terminami i zapisami.
              Zajmie to minutę.
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {ORGANIZATION_PERKS.map((perk) => (
                <li key={perk} className="rounded-full bg-paper px-2.5 py-1 text-[12.5px] font-extrabold text-accent-fg">
                  {perk}
                </li>
              ))}
            </ul>
            <Link
              to={FOUND_ORGANIZATION_PATH}
              className={`flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-primary px-5 text-[16px] font-extrabold text-on-primary hover:brightness-95 ${FOCUS_RING}`}
            >
              Załóż organizację
              <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.4} />
            </Link>
          </section>
        </div>
      ) : (
        <div className={CARD}>
          <Link
            to={`/${organizationSlug}`}
            className={`flex min-h-[84px] items-center gap-3.5 bg-primary px-4 py-3.5 text-on-primary ${FOCUS_RING} focus-visible:-outline-offset-4`}
          >
            <span
              aria-hidden="true"
              className="flex h-13 w-13 flex-none items-center justify-center rounded-2xl bg-paper font-serif text-[18px] font-extrabold text-primary-fg"
            >
              {organization ? initialsOf(organization.name) : <Building2 className="h-6 w-6" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-serif text-[19px] font-extrabold">{organization?.name ?? organizationSlug}</span>
              <span className="text-[13.5px] opacity-90">Moja organizacja · zobacz stronę</span>
            </span>
            <ChevronRight aria-hidden="true" className="h-5 w-5 flex-none" strokeWidth={2.2} />
          </Link>
          <Link
            to={viewPath("organization/stats")}
            className={`flex min-h-[68px] items-center gap-3 border-b border-line px-4 py-3 text-ink hover:bg-cream ${FOCUS_RING} focus-visible:-outline-offset-2`}
          >
            <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-primary-soft text-primary-fg">
              <BarChart3 className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[16px] font-extrabold">Statystyki organizacji</span>
              <span className="text-[13px] text-ink-soft">Uczestnicy i rzeczy z Twoich spotkań</span>
            </span>
            <ChevronRight aria-hidden="true" className="h-5 w-5 flex-none text-ink-soft" strokeWidth={2.2} />
          </Link>
          {organization && (
            <>
              <EditRow label="Nazwa organizacji" value={organization.name} onClick={() => setEditing("organization")} />
              <div aria-hidden="true" className="mx-4 h-px bg-line" />
            </>
          )}
          <EditRow
            label="Twoje imię i nazwisko"
            value={profile.display_name}
            initials={initialsOf(profile.display_name)}
            onClick={() => setEditing("person")}
          />
          <p className="px-4 pb-3.5 pl-[68px] text-[12.5px] leading-snug text-ink-soft">{PERSON_NAME_HINT}</p>
        </div>
      )}

      {editing === "person" && (
        <TextEditSheet
          label="Imię i nazwisko"
          hint={PERSON_NAME_HINT}
          initial={profile.display_name}
          multiline={false}
          required
          maxLength={MAX_NAME_LENGTH}
          onSave={async (display_name) => {
            // `PATCH /people/me` replaces the bio too, so the stored one goes along.
            await updateDetails({ display_name, bio: profile.bio });
            reloadPanel();
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {editing === "organization" && organization && (
        <TextEditSheet
          label="Nazwa organizacji"
          hint={ORGANIZATION_NAME_HINT}
          initial={organization.name}
          multiline={false}
          required
          maxLength={MAX_NAME_LENGTH}
          onSave={async (name) => {
            await updateOrganization(organization.id, { name });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
