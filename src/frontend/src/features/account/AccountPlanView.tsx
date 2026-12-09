import { ArrowRight, BarChart3, Building2, ChevronRight, Image, Star, User, Users, type LucideIcon } from "lucide-react";
import type { MyPlanResponse, PlanQuota } from "../../api/plans";
import { useMyPlan } from "../../hooks/useMyPlan";
import { Link } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import { pluralPl } from "../../utils/plural";
import { planRow, type PlanRow } from "./planUsage";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const CARD = "overflow-hidden rounded-[22px] border border-line bg-paper";
const ALERT = "rounded-2xl bg-danger-soft px-3 py-2.5 text-sm text-danger";
const FOUND_ORGANIZATION_PATH = "/organization";

interface Feature {
  key: keyof PlanQuota;
  label: string;
  Icon: LucideIcon;
  /** What to do at the limit; `canFound` adds founding an Organization. */
  limitHint: (limit: number, canFound: boolean) => string;
}

const FEATURES: Feature[] = [
  {
    key: "groups",
    label: "Grupy",
    Icon: Users,
    limitHint: (limit, canFound) =>
      `Masz już ${limit} ${pluralPl(limit, "grupę", "grupy", "grup")}. Usuń jedną${
        canFound ? " albo załóż organizację" : ""
      }, żeby dodać kolejną.`,
  },
  {
    key: "featured",
    label: "Wyróżnione rzeczy",
    Icon: Star,
    limitHint: () => "Zdejmij wyróżnienie z innej rzeczy, żeby wyróżnić nową.",
  },
  {
    key: "scenes",
    label: "Własne sceny",
    Icon: Image,
    limitHint: () => "Usuń scenę, żeby dodać nową.",
  },
];

function UsageRow({ row, Icon, hint }: { row: PlanRow; Icon: LucideIcon; hint: string }) {
  return (
    <li className="border-t border-line py-3 first:border-t-0">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-xl bg-cream text-primary-fg">
          <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
        </span>
        <span className="min-w-0 flex-1 text-[15.5px] font-extrabold text-ink">{row.label}</span>
        {row.disabled ? (
          <span className="text-[14px] text-ink-soft">{row.text}</span>
        ) : (
          <span className="flex flex-none items-center gap-1.5">
            {row.atLimit && (
              <span className="rounded-lg bg-[#ffe6d5] px-2 py-0.5 text-[12px] font-extrabold text-[#a0430a]">limit</span>
            )}
            <span className="text-[15px] font-extrabold text-ink">{row.text}</span>
          </span>
        )}
      </div>
      {!row.disabled && (
        <div aria-hidden="true" className="mt-2 ml-[50px] h-2 overflow-hidden rounded-full bg-line">
          <div className={`h-full rounded-full ${row.atLimit ? "bg-orange" : "bg-primary"}`} style={{ width: `${row.percent}%` }} />
        </div>
      )}
      {row.atLimit && <p className="mt-2 ml-[50px] text-[13px] leading-snug text-ink-soft">{hint}</p>}
    </li>
  );
}

/** `/plan`: the plan's name, how much of each limit is used and, for a
 * person, a comparison with what founding an Organization would give. */
export function AccountPlanView() {
  return (
    <div>
      <Link
        to={viewPath("account")}
        className={`mb-1.5 inline-block rounded-md text-sm font-extrabold text-primary-fg ${FOCUS_RING}`}
      >
        ‹ Konto
      </Link>
      <h1 className="mt-1 mb-3.5 font-serif text-[28px] leading-tight font-extrabold tracking-tight text-ink">
        Mój plan
      </h1>
      <PlanContent />
    </div>
  );
}

function PlanContent() {
  const { data: plan, loading, error, refetch } = useMyPlan();
  if (loading) return <p className="text-[15px] text-ink-soft">Ładowanie planu…</p>;
  if (error || !plan) {
    return (
      <p role="alert" className={ALERT}>
        {error ?? "Nie udało się wczytać planu."}{" "}
        <button type="button" onClick={() => void refetch()} className={`font-bold underline ${FOCUS_RING}`}>
          Spróbuj ponownie
        </button>
      </p>
    );
  }

  const isOrganization = plan.upgrade === null;
  const rows = FEATURES.map((feature) => ({
    feature,
    row: planRow(feature.label, plan.usage[feature.key], plan.limits[feature.key]),
  }));
  const PlanIcon = isOrganization ? Building2 : User;

  return (
    <div className="flex flex-col gap-3.5">
      <section aria-labelledby="plan-name" className={CARD}>
        <div
          className={`flex items-center gap-3 p-4 ${
            isOrganization ? "bg-primary text-on-primary" : "border-b border-line bg-paper text-ink"
          }`}
        >
          <span
            aria-hidden="true"
            className={`flex h-12 w-12 flex-none items-center justify-center rounded-[15px] text-primary-fg ${
              isOrganization ? "bg-paper" : "bg-primary-soft"
            }`}
          >
            <PlanIcon className="h-6 w-6" strokeWidth={2} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span
              className={`text-[12.5px] font-extrabold tracking-[.08em] uppercase ${
                isOrganization ? "text-on-ink" : "text-ink-soft"
              }`}
            >
              Twój plan
            </span>
            <h2 id="plan-name" className="font-serif text-[22px] leading-tight font-extrabold">
              {plan.name}
            </h2>
          </span>
          <span className="flex-none rounded-full bg-primary-soft px-2.5 py-1 text-[12.5px] font-extrabold text-primary-fg">
            Darmowy
          </span>
        </div>
        <ul className="px-4 pt-1 pb-2">
          {rows.map(({ feature, row }) => (
            <UsageRow
              key={feature.key}
              row={row}
              Icon={feature.Icon}
              hint={feature.limitHint(plan.limits[feature.key], !isOrganization)}
            />
          ))}
        </ul>
      </section>

      {plan.upgrade && <UpgradeCard plan={plan} upgradeLimits={plan.upgrade.limits} groupsAtLimit={rows[0].row.atLimit} />}

      {isOrganization && (
        <Link
          to={viewPath("organization/stats")}
          className={`flex min-h-16 items-center gap-3 rounded-[22px] border border-line bg-paper px-4 py-3 text-ink hover:bg-cream ${FOCUS_RING}`}
        >
          <span aria-hidden="true" className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-xl bg-cream text-primary-fg">
            <BarChart3 className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15.5px] font-extrabold">Statystyki organizacji</span>
            <span className="text-[13px] text-ink-soft">Uczestnicy i rzeczy z Twoich spotkań</span>
          </span>
          <ChevronRight aria-hidden="true" className="h-[18px] w-[18px] flex-none" strokeWidth={2.2} />
        </Link>
      )}
    </div>
  );
}

/** A limit as a comparison cell: „—” for a feature turned off (0). */
function limitCell(limit: number, upTo: boolean): string {
  if (limit === 0) return "—";
  return upTo ? `do ${limit}` : String(limit);
}

function UpgradeCard({
  plan,
  upgradeLimits,
  groupsAtLimit,
}: {
  plan: MyPlanResponse;
  upgradeLimits: PlanQuota;
  groupsAtLimit: boolean;
}) {
  const comparison = [
    ...FEATURES.map((feature) => ({
      label: feature.label,
      now: limitCell(plan.limits[feature.key], false),
      organization: limitCell(upgradeLimits[feature.key], true),
    })),
    { label: "Strona organizacji", now: "—", organization: "tak" },
    { label: "Podstawowe statystyki", now: "—", organization: "tak" },
  ];
  const cell = "border-t border-line px-2 py-2.5 text-center";
  const organizationCell = "border-t border-[#cdebdd] bg-primary-soft px-3 py-2.5 text-center font-extrabold text-primary-fg";

  return (
    <section
      aria-labelledby="plan-upgrade"
      className="flex flex-col gap-3 rounded-[22px] border border-[#d5e3a6] bg-accent-soft px-4 py-[18px]"
    >
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-[46px] w-[46px] flex-none items-center justify-center rounded-[14px] bg-accent text-ink">
          <Building2 className="h-6 w-6" strokeWidth={2} />
        </span>
        <h2 id="plan-upgrade" className="font-serif text-[19px] leading-tight font-extrabold text-ink">
          {groupsAtLimit ? "Potrzebujesz więcej grup? Załóż organizację" : "Więcej z organizacją"}
        </h2>
      </div>
      <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-2xl bg-paper text-[14.5px] text-ink">
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2.5 text-left">
              <span className="sr-only">Funkcja</span>
            </th>
            <th scope="col" className="px-2 py-2.5 text-center text-[12px] font-extrabold text-ink-soft">
              Teraz
            </th>
            <th scope="col" className="bg-primary-soft px-3 py-2.5 text-center text-[12px] font-extrabold text-primary-fg">
              Organizacja
            </th>
          </tr>
        </thead>
        <tbody>
          {comparison.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="border-t border-line px-3 py-2.5 text-left font-extrabold">
                {row.label}
              </th>
              <td className={`${cell} text-ink-soft`}>{row.now}</td>
              <td className={organizationCell}>{row.organization}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Link
        to={FOUND_ORGANIZATION_PATH}
        className={`flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-primary px-5 text-[16px] font-extrabold text-on-primary hover:brightness-95 ${FOCUS_RING}`}
      >
        Załóż organizację
        <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.4} />
      </Link>
      <p className="text-center text-[13px] text-ink">Zajmie to minutę.</p>
    </section>
  );
}
