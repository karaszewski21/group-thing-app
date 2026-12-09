import { ChevronRight, Search } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type { WantResponse } from "../../api/wants";
import { BellIcon } from "../../components/shared/appIcons";
import { FOCUS_CLASS } from "../../components/shared/chipStyles";
import { useWants } from "../../hooks/useWants";
import { Link } from "../../routing/navigation";
import { viewPath, wantPath } from "../../routing/paths";
import { PanelSectionSkeleton } from "../panel/PanelRouteStates";
import {
  agoLabel,
  daysLabel,
  daysUntil,
  daysUntilRemoval,
  matchCountLabel,
  newCountLabel,
  wantSummary,
} from "./wantText";
import { MatchingBadge } from "./MatchingStatus";
import { resolveWantedListView } from "./wantedListViewState";
import { AccountAddLink, AccountEmptyState, AccountSubPageHeader } from "../account/AccountSubPageHeader";
import { ACCOUNT_PRIMARY_BUTTON, ACCOUNT_SECTION_LABEL } from "../account/accountPageStyles";

/** "Przedłuż" appears on a want with this many days left, or fewer. */
const EXTEND_OFFER_DAYS = 7;

const INTRO = "Zapisz, czego potrzebujesz. Damy znać, gdy ktoś doda pasującą rzecz.";
const EXAMPLES = ["fotelik samochodowy", "kurtka zimowa 122", "rowerek biegowy"];
const GHOST_BUTTON = `flex min-h-10 flex-none items-center justify-center rounded-full border-[1.5px] border-line bg-paper px-3.5 text-sm font-extrabold text-ink hover:bg-cream disabled:opacity-60 ${FOCUS_CLASS}`;
const PILL = "flex-none rounded-full px-2.5 py-0.5 text-xs font-extrabold";
const META = "text-[13px] text-ink-soft";
const ALERT = "text-[12.5px] font-semibold text-danger";

type WantAction = (id: string) => Promise<unknown>;

/** "Szukam" (/wanted): the caller's wants, the active ones with their match
 * counts, the expired and fulfilled ones until the server removes them.
 * Adding and editing have their own pages. */
export function WantedListView() {
  const { data, loading, error, refetch, extend, resume } = useWants();
  const view = resolveWantedListView({ loading, error, wants: data });

  switch (view.kind) {
    case "loading":
      return (
        <WantedListFrame>
          <PanelSectionSkeleton />
        </WantedListFrame>
      );
    case "error":
      return (
        <WantedListFrame>
          <p role="alert" className={ALERT}>
            {view.message}
          </p>
          <button type="button" onClick={() => void refetch()} className={`${GHOST_BUTTON} mt-3`}>
            Spróbuj ponownie
          </button>
        </WantedListFrame>
      );
    case "empty":
      return (
        <WantedListFrame>
          <EmptyWants />
        </WantedListFrame>
      );
    case "list":
      return (
        <WantedListFrame withAddLink>
          {view.refreshError && (
            <p role="alert" className={`${ALERT} mb-3`}>
              {view.refreshError}
            </p>
          )}
          <WantSections wants={view.wants} extend={extend} resume={resume} />
        </WantedListFrame>
      );
  }
}

function WantedListFrame({ withAddLink = false, children }: { withAddLink?: boolean; children: ReactNode }) {
  return (
    <>
      <AccountSubPageHeader
        title="Szukam"
        intro={INTRO}
        action={withAddLink && <AccountAddLink to={viewPath("add/wanted")} />}
      />
      {children}
    </>
  );
}

function EmptyWants() {
  return (
    <AccountEmptyState
      icon={<Search className="h-[30px] w-[30px]" strokeWidth={2.2} />}
      tone="accent"
      title="Czego potrzebujesz?"
      text="Zapisz rzecz, której szukasz. Gdy ktoś ją doda, dostaniesz powiadomienie."
    >
      <p className="flex flex-wrap justify-center gap-1.5">
        {EXAMPLES.map((example) => (
          <span key={example} className="rounded-full bg-cream px-3 py-1.5 text-[13px] font-extrabold text-ink">
            {example}
          </span>
        ))}
      </p>
      <Link to={viewPath("add/wanted")} className={ACCOUNT_PRIMARY_BUTTON}>
        + Dodaj poszukiwanie
      </Link>
    </AccountEmptyState>
  );
}

/** Active wants first, as cards; the expired and fulfilled ones in one card below. */
function WantSections({ wants, extend, resume }: { wants: WantResponse[]; extend: WantAction; resume: WantAction }) {
  const active = wants.filter((want) => want.status === "ACTIVE");
  const closed = wants.filter((want) => want.status !== "ACTIVE");
  return (
    <div className="flex flex-col gap-4">
      {active.length > 0 && (
        <section aria-labelledby="wants-active">
          <h2 id="wants-active" className={ACCOUNT_SECTION_LABEL}>
            Aktywne · {active.length}
          </h2>
          <ul aria-label="Aktywne poszukiwania" className="flex flex-col gap-2.5">
            {active.map((want) => (
              <ActiveWantCard key={want.id} want={want} extend={extend} />
            ))}
          </ul>
        </section>
      )}
      {closed.length > 0 && (
        <section aria-labelledby="wants-closed">
          <h2 id="wants-closed" className={ACCOUNT_SECTION_LABEL}>
            Zakończone · {closed.length}
          </h2>
          <ul aria-label="Zakończone poszukiwania" className="overflow-hidden rounded-[22px] border border-line bg-paper">
            {closed.map((want) => (
              <ClosedWantRow key={want.id} want={want} resume={resume} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** One card action: busy while it runs, and the server's message when it fails. */
function useWantAction(action: WantAction, wantId: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await action(wantId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run };
}

function WantCardHeader({ want, summary, pill }: { want: WantResponse; summary: string; pill?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2.5">
      <div className="min-w-0 flex-1">
        <h3 className="text-[16.5px] font-extrabold wrap-break-word text-ink">
          <Link to={wantPath(want.id)} className={`rounded-md ${FOCUS_CLASS}`}>
            {want.name}
          </Link>
        </h3>
        <p className={META}>{summary}</p>
      </div>
      {pill}
    </div>
  );
}

function ActiveWantCard({ want, extend }: { want: WantResponse; extend: WantAction }) {
  const { busy, error, run } = useWantAction(extend, want.id);
  const errorId = useId();
  const daysLeft = daysUntil(want.expires_at);

  return (
    <li className="flex flex-col gap-2.5 rounded-[22px] border border-line bg-paper p-3.5">
      <WantCardHeader
        want={want}
        summary={wantSummary(want, "name")}
        pill={
          !want.matching &&
          want.new_match_count > 0 && (
            <span className={`${PILL} bg-primary text-on-primary`}>{newCountLabel(want.new_match_count)}</span>
          )
        }
      />
      <MatchBand want={want} />
      <div className={`flex flex-wrap items-center gap-x-1.5 ${META}`}>
        <p className={daysLeft <= EXTEND_OFFER_DAYS ? "font-bold text-danger" : undefined}>
          Ważne jeszcze {daysLabel(daysLeft)}
        </p>
        {daysLeft <= EXTEND_OFFER_DAYS && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run()}
              aria-label={`Przedłuż na 90 dni: ${want.name}`}
              aria-describedby={error ? errorId : undefined}
              className={`-my-2 rounded-md py-2 text-sm font-extrabold text-primary-fg disabled:opacity-60 ${FOCUS_CLASS}`}
            >
              Przedłuż na 90 dni
            </button>
          </>
        )}
      </div>
      {error && (
        <p id={errorId} role="alert" className={ALERT}>
          {error}
        </p>
      )}
    </li>
  );
}

/** The card's results line: "Szukamy…" while the matcher has yet to answer,
 * then the match count or the empty band. */
function MatchBand({ want }: { want: WantResponse }) {
  if (want.matching) return <MatchingBadge />;
  if (want.match_count > 0) {
    return (
      <Link
        to={wantPath(want.id)}
        className={`flex min-h-11 items-center justify-between gap-2 rounded-2xl bg-primary-soft px-3 text-[14.5px] font-extrabold text-primary-fg hover:brightness-97 ${FOCUS_CLASS}`}
      >
        {matchCountLabel(want.match_count)}
        <ChevronRight aria-hidden="true" className="h-[18px] w-[18px] flex-none" strokeWidth={2.2} />
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-2xl bg-cream px-3 py-2.5 text-sm text-ink">
      <BellIcon c="currentColor" />
      <p>Jeszcze nic · powiadomimy Cię</p>
    </div>
  );
}

/** An expired or fulfilled want, a row of the „Zakończone” card; both come
 * back through resume. */
function ClosedWantRow({ want, resume }: { want: WantResponse; resume: WantAction }) {
  const { busy, error, run } = useWantAction(resume, want.id);
  const errorId = useId();
  const fulfilled = want.status === "FULFILLED";
  const closedAt = want.closed_at ?? want.expires_at;
  const actionLabel = fulfilled ? "Szukam znowu" : "Wznów";

  return (
    <li className="flex flex-col gap-2 border-t border-line py-3 pr-3 pl-3.5 first:border-t-0">
      <div className="flex items-center gap-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-[15.5px] font-extrabold wrap-break-word text-ink-soft">
            <Link to={wantPath(want.id)} className={`rounded-md ${FOCUS_CLASS}`}>
              {want.name}
            </Link>
          </h3>
          <p className={`flex flex-wrap items-center gap-x-1.5 ${META}`}>
            {fulfilled ? (
              <span className={`${PILL} bg-primary-soft text-primary-fg`}>Znalezione</span>
            ) : (
              <span className={`${PILL} bg-cream text-ink-soft`}>Wygasło</span>
            )}{" "}
            <span>{agoLabel(closedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>zniknie za {daysLabel(daysUntilRemoval(closedAt))}</span>
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          aria-label={`${actionLabel}: ${want.name}`}
          aria-describedby={error ? errorId : undefined}
          className={`${GHOST_BUTTON} min-h-10 px-3 text-[13.5px]`}
        >
          {actionLabel}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className={ALERT}>
          {error}
        </p>
      )}
    </li>
  );
}
