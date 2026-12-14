import { useContext, useId, type ReactNode } from "react";
import { Link, useAppParams } from "../../routing/navigation";
import type { GroupMemberResponse, GroupResponse } from "../../api/groups";
import type { TermResponse } from "../../api/terms";
import { JoinCodeCard } from "./JoinCodeCard";
import { GroupScene } from "./GroupScene";
import { GroupDetailsSkeleton } from "./GroupsSkeleton";
import { useGroupDetails } from "../../hooks/useGroupDetails";
import { useNearestGroupTerm } from "../../hooks/useNearestGroupTerm";
import { useJoinCode } from "../../hooks/useJoinCode";
import { useOpenAndNavigate } from "../../hooks/useOpenAndNavigate";
import { groupEditPath, groupStatsPath, viewPath } from "../../routing/paths";
import { formatPrice, initials, termTime } from "../../utils/appHelpers";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { AppDataContext } from "../panel/appDataStore";

const VISIBILITY_LABEL = { PUBLIC: "Publiczna", PRIVATE: "Prywatna (dostęp z kodem)" } as const;
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const BUTTON = `flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-extrabold ${FOCUS}`;
/** The most active members get the solid badge. */
const REGULAR_FROM = 5;

/** Group details plus everyone who signed up for its terms (`/groups/:groupId`),
 * a panel view. It loads its own data rather than AppDataProvider's, like
 * TermAttendeesPage. The backend lets the group's organizer and its members in. */
export function GroupDetailsPage() {
  const { groupId = "" } = useAppParams();
  const { group, members, denied, notFound, error, loading, refetch } = useGroupDetails(groupId);
  const isPrivate = group?.visibility === "PRIVATE";
  const joinCode = useJoinCode(groupId, { enabled: isPrivate });
  // GroupResponse carries no organizer flag: the panel's own groups say it
  // when the panel is there, else the join-code endpoint, whose 403 alone
  // means "not the organizer". A failed fetch must not hide the chat (the
  // backend gates the chat itself).
  const panel = useContext(AppDataContext);
  const leads = panel?.myGroups.some((g) => g.id === groupId) ?? false;
  const mayBeOrganizer = leads || joinCode.status === "ready" || joinCode.status === "error";
  // Only the organizer gets the nearest term: its stat and the code card's link.
  const organizerKnown = leads || joinCode.status === "ready";
  const nearestTerm = useNearestGroupTerm(groupId, { enabled: group !== null && organizerKnown });

  return (
    <GroupDetailsBody
      group={group}
      members={members}
      denied={denied}
      notFound={notFound}
      error={error}
      loading={loading}
      onRetry={() => void refetch()}
      nearestTerm={organizerKnown ? nearestTerm : undefined}
      organizerActions={
        group &&
        leads && (
          <>
            <Link
              to={viewPath("add/term")}
              onClick={() => panel?.selectTermGroup(group.id)}
              className={`${BUTTON} bg-primary text-on-primary`}
            >
              + Termin
            </Link>
            <Link
              to={groupEditPath(group.id)}
              aria-label={`Edytuj grupę ${group.name}`}
              className={`${BUTTON} border-[1.5px] border-line bg-paper text-ink hover:border-line-strong`}
            >
              Edytuj
            </Link>
            <Link
              to={groupStatsPath(group.id)}
              className={`${BUTTON} gap-1.5 border-[1.5px] border-line bg-paper text-ink hover:border-line-strong`}
            >
              <span aria-hidden="true">📊</span>
              Statystyki
            </Link>
          </>
        )
      }
      messageGroupCard={group && isPrivate && mayBeOrganizer && <GroupChatCard groupId={groupId} />}
      joinCodeCard={
        group &&
        isPrivate && (
          <JoinCodeCard
            group={group}
            code={joinCode.code}
            status={joinCode.status}
            onRetry={joinCode.refetch}
            regenerate={joinCode.regenerate}
            termId={nearestTerm?.id ?? null}
          />
        )
      }
    />
  );
}

interface GroupDetailsBodyProps {
  group: GroupResponse | null;
  members: GroupMemberResponse[];
  denied: boolean;
  notFound: boolean;
  error: string | null;
  loading: boolean;
  onRetry: () => void;
  /** `undefined` when the caller is not known as the organizer: no stat then. */
  nearestTerm: TermResponse | null | undefined;
  /** „+ Termin”, „Edytuj” and „📊 Statystyki”, for the group's organizer. */
  organizerActions: ReactNode;
  /** Shown above the join-code card (PRIVATE groups, organizer only). */
  messageGroupCard: ReactNode;
  /** Shown beside the members (PRIVATE groups only). */
  joinCodeCard: ReactNode;
}

function GroupDetailsBody({
  group,
  members,
  denied,
  notFound,
  error,
  loading,
  onRetry,
  nearestTerm,
  organizerActions,
  messageGroupCard,
  joinCodeCard,
}: GroupDetailsBodyProps) {
  if (denied) {
    return <p className="mt-3 text-[12.5px] text-ink-soft">Nie masz dostępu do tej grupy.</p>;
  }
  if (notFound) {
    return <p className="mt-3 text-[12.5px] text-ink-soft">Nie znaleziono tej grupy.</p>;
  }
  if (error) {
    return (
      <div className="mt-3">
        <p className="text-[12.5px] font-semibold text-danger">Nie udało się wczytać grupy — spróbuj ponownie</p>
        <p className="mt-0.5 text-[11.5px] text-ink-soft">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-xl border border-line bg-paper px-4 py-2 text-[13px] font-semibold text-ink transition-colors hover:bg-cream"
        >
          Spróbuj ponownie
        </button>
      </div>
    );
  }
  if (loading || !group) {
    return <GroupDetailsSkeleton />;
  }

  const side = messageGroupCard || joinCodeCard;
  return (
    <div className="@container mx-auto w-full max-w-250">
      <Link
        to={viewPath("groups")}
        className={`rounded text-[13px] font-extrabold text-ink-soft hover:text-ink ${FOCUS}`}
      >
        ‹ Moje grupy
      </Link>
      <GroupHeader group={group} members={members} actions={organizerActions} />
      <GroupStats group={group} nearestTerm={nearestTerm} />

      <div
        className={`mt-3.5 grid grid-cols-1 items-start gap-3.5 ${side ? "@3xl:grid-cols-[340px_minmax(0,1fr)]" : ""}`}
      >
        {side && (
          <div className="flex flex-col gap-3.5 [&>*]:mt-0">
            {messageGroupCard}
            {joinCodeCard}
          </div>
        )}
        <section
          aria-labelledby="group-members-title"
          className="rounded-[24px] border border-line bg-paper px-4 pt-3.5 pb-2"
        >
          <h2
            id="group-members-title"
            className="flex items-baseline justify-between gap-3 px-1 font-serif text-lg font-extrabold text-ink"
          >
            Uczestnicy terminów
          </h2>
          {members.length === 0 ? (
            <p className="mt-2.5 mb-2 rounded-2xl border border-dashed border-line p-4 text-[13px] text-ink-soft">
              Nikt jeszcze nie zapisał się na żaden termin tej grupy.
            </p>
          ) : (
            <ul className="mt-1">
              {members.map((m) => (
                <GroupMemberRow key={m.party_id} member={m} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** The group in one card: its 4:5 scene, visibility, name, description, the
 * facts as chips and the organizer's actions. */
function GroupHeader({
  group,
  members,
  actions,
}: {
  group: GroupResponse;
  members: GroupMemberResponse[];
  actions: ReactNode;
}) {
  const isPrivate = group.visibility === "PRIVATE";
  return (
    <section className="mt-2.5 flex items-start gap-3.5 rounded-[28px] border border-line bg-paper p-3.5 @2xl:gap-6 @2xl:p-5.5">
      <div className="w-24 flex-none @2xl:w-44">
        <GroupScene group={group} />
      </div>
      <div className="min-w-0 flex-1">
        <span
          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
            isPrivate ? "bg-ink text-on-ink" : "bg-primary-soft text-primary-fg"
          }`}
        >
          {VISIBILITY_LABEL[group.visibility]}
        </span>
        <h1 className="mt-1.5 font-serif text-2xl leading-tight font-extrabold tracking-tight wrap-break-word text-ink @2xl:text-[38px]">
          {group.name}
        </h1>
        <p className="mt-1 text-[13px] font-bold text-ink-soft">
          {members.length === 0
            ? "Brak uczestników"
            : `${members.length} ${pluralPl(members.length, "uczestnik", "uczestników", "uczestników")}`}
        </p>
        {group.description && (
          <p className="mt-2 text-sm leading-normal text-ink-soft @2xl:text-[15px]">{group.description}</p>
        )}
        <dl className="mt-3 flex flex-wrap gap-1.5 text-[12.5px] text-ink-soft">
          <Fact label="Domyślne miejsce">{group.default_location?.label ?? "Nie ustawiono"}</Fact>
          <Fact label="Limit miejsc">
            {group.default_capacity != null ? String(group.default_capacity) : "Bez limitu"}
          </Fact>
          {group.default_price && <Fact label="Cena terminu">{formatPrice(group.default_price)}</Fact>}
          <Fact label="Od">{dayjs(group.created_at).format("D MMMM YYYY")}</Fact>
        </dl>
        {(actions || group.organizer_slug) && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {actions}
            {group.organizer_slug && (
              <Link
                to={`/${group.organizer_slug}`}
                className={`rounded px-1 text-[13px] font-extrabold text-primary-fg hover:underline ${FOCUS}`}
              >
                Zobacz stronę organizatora ›
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** One fact chip: a quiet label and its value, kept as a term/description pair. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-cream px-2.5 py-1">
      <dt>{label}:</dt>
      <dd className="font-bold text-ink">{children}</dd>
    </div>
  );
}

/** Terms so far and the nearest one. */
function GroupStats({ group, nearestTerm }: { group: GroupResponse; nearestTerm: TermResponse | null | undefined }) {
  const terms = group.term_count ?? null;
  if (terms === null && nearestTerm === undefined) return null;
  return (
    <div className="mt-3 grid grid-cols-2 gap-2.5">
      {terms !== null && (
        <div className="rounded-[18px] border border-line bg-paper px-3.5 py-3">
          <b className="block font-serif text-2xl leading-none font-extrabold text-ink">{terms}</b>
          <span className="mt-1 block text-[12.5px] text-ink-soft">
            {pluralPl(terms, "termin", "terminy", "terminów")} w grupie
          </span>
        </div>
      )}
      {nearestTerm !== undefined && (
        <div className="rounded-[18px] border border-line bg-paper px-3.5 py-3">
          <b className="block font-serif text-lg leading-tight font-extrabold text-ink">
            {nearestTerm ? dayjs(nearestTerm.occurs_on.slice(0, 10)).format("dd D MMM") : "—"}
          </b>
          <span className="mt-1 block text-[12.5px] text-ink-soft">
            {nearestTerm
              ? `najbliższy termin${termTime(nearestTerm.occurs_on) ? ` · ${termTime(nearestTerm.occurs_on)}` : ""}`
              : "brak zaplanowanych"}
          </span>
        </div>
      )}
    </div>
  );
}

/** The organizer's way into the group chat, styled like JoinCodeCard. */
function GroupChatCard({ groupId }: { groupId: string }) {
  const titleId = useId();
  const { open, busy, error } = useOpenAndNavigate();

  return (
    <section aria-labelledby={titleId} className="rounded-[24px] border border-line bg-paper p-4">
      <h3 id={titleId} className="font-serif text-lg font-extrabold text-ink">
        Czat grupy
      </h3>
      <p className="mt-0.5 mb-3 text-[13px] text-ink-soft">Napisz do wszystkich członków grupy.</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void open({ kind: "GROUP", id: groupId })}
        className={`min-h-11 w-full rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary disabled:opacity-60 ${FOCUS}`}
      >
        Otwórz czat grupy
      </button>
      {error && (
        <p role="alert" className="mt-1.5 text-xs font-semibold text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

function GroupMemberRow({ member }: { member: GroupMemberResponse }) {
  const n = member.terms_attended;
  const name = member.display_name || "Bez nazwy";
  return (
    <li className="flex items-center gap-3 border-t border-line px-1 py-3 first:border-t-0">
      <span
        aria-hidden="true"
        className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-primary-soft text-[13px] font-extrabold text-primary-fg"
      >
        {initials(name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold text-ink">{name}</p>
        {member.family_name && <p className="truncate text-[12.5px] text-ink-soft">{member.family_name}</p>}
        <p className="text-[12.5px] text-ink-soft">ostatnio: {dayjs(member.last_term_on).format("D MMMM YYYY")}</p>
      </div>
      <span
        className={`flex-none rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
          n >= REGULAR_FROM ? "bg-primary text-on-primary" : "bg-primary-soft text-primary-fg"
        }`}
      >
        {n} {pluralPl(n, "termin", "terminy", "terminów")}
      </span>
    </li>
  );
}
