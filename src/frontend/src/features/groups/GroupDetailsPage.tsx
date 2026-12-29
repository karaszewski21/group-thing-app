import { useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useAppNavigate, useAppParams, useNavigationState } from "../../routing/navigation";
import { deleteGroup, type GroupMemberResponse, type GroupResponse } from "../../api/groups";
import { serverMessageOr } from "../../api/problem";
import type { TermResponse } from "../../api/terms";
import { DeleteGroupDialog } from "./DeleteGroupDialog";
import { JoinCodeCard } from "./JoinCodeCard";
import { GroupScene } from "./GroupScene";
import { GroupSettingsCard, GroupSettingSheet } from "./GroupSettings";
import { GroupDetailsSkeleton } from "./GroupsSkeleton";
import { returnedSheet, type GroupPageReturn, type GroupPatch, type GroupSheet } from "./groupSheets";
import { MY_PLAN_KEY } from "../../hooks/myPlanKey";
import { useGroupDetails } from "../../hooks/useGroupDetails";
import { useMyScenes } from "../../hooks/useMyScenes";
import { useNearestGroupTerm } from "../../hooks/useNearestGroupTerm";
import { useJoinCode } from "../../hooks/useJoinCode";
import { useOpenAndNavigate } from "../../hooks/useOpenAndNavigate";
import { useUpdateGroup } from "../../hooks/useUpdateGroup";
import { groupDetailsPath, groupStatsPath, groupTermsPath, viewPath } from "../../routing/paths";
import { formatPrice, initials, sceneEditPath, termPublicPath, termTime } from "../../utils/appHelpers";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import type { AppDataContextValue } from "../panel/AppDataContext";
import { AppDataContext } from "../panel/appDataStore";
import { seatCountLabel } from "../scenes/sceneLayout";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const BUTTON = `flex min-h-12 flex-1 basis-36 items-center justify-center rounded-full px-4 text-[15px] font-extrabold ${FOCUS}`;
const LINK_ROW = `flex min-h-13 w-full items-center justify-between gap-3 border-t border-line/60 px-4 text-left text-[15px] font-extrabold first:border-t-0 hover:bg-cream ${FOCUS} focus-visible:-outline-offset-2`;
/** The most active members get the solid badge. */
const REGULAR_FROM = 5;
const MEMBERS_SHOWN = 3;
/** Long enough to reach „Cofnij”. */
const NOTICE_MS = 8000;

/** Group details plus everyone who signed up for its terms (`/groups/:groupId`),
 * a panel view. It loads its own data rather than AppDataProvider's, like
 * TermAttendeesPage. The backend lets the group's organizer and its members
 * in. The organizer changes the scene and the settings here, in sheets. */
export function GroupDetailsPage() {
  const { groupId = "" } = useAppParams();
  const { group, members, denied, notFound, error, loading, refetch } = useGroupDetails(groupId);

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
          onClick={() => void refetch()}
          className="mt-3 rounded-xl border border-line bg-paper px-4 py-2 text-[13px] font-semibold text-ink transition-colors hover:bg-cream"
        >
          Spróbuj ponownie
        </button>
      </div>
    );
  }
  if (loading || !group) return <GroupDetailsSkeleton />;
  return <GroupDetails group={group} members={members} />;
}

function GroupDetails({ group, members }: { group: GroupResponse; members: GroupMemberResponse[] }) {
  const isPrivate = group.visibility === "PRIVATE";
  const joinCode = useJoinCode(group.id, { enabled: isPrivate });
  // GroupResponse carries no organizer flag: the panel's own groups say it
  // when the panel is there, else the join-code endpoint, whose 403 alone
  // means "not the organizer". A failed fetch must not hide the chat (the
  // backend gates the chat itself).
  const panel = useContext(AppDataContext);
  const leader = panel?.myGroups.some((g) => g.id === group.id) ? panel : null;
  const mayBeOrganizer = leader !== null || joinCode.status === "ready" || joinCode.status === "error";
  // Only the organizer gets the nearest term: its card and the code card's link.
  const organizerKnown = leader !== null || joinCode.status === "ready";
  const nearestTerm = useNearestGroupTerm(group.id, { enabled: organizerKnown });

  const back = returnedSheet(useNavigationState<GroupPageReturn>((state) => returnedSheet(state) !== null));
  const [open, setOpen] = useState<{ sheet: GroupSheet; returned: string | null } | null>(back);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<{ text: string; undo?: () => void } | null>(null);
  const updateGroup = useUpdateGroup();

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  function openSheet(sheet: GroupSheet) {
    setNotice(null); // It would lie over the sheet's fields.
    setOpen({ sheet, returned: null });
  }

  async function save(patch: GroupPatch) {
    await updateGroup(group, patch);
    leader?.discardGroupEdit();
    void leader?.load({ silent: true });
  }

  async function saveFromSheet(patch: GroupPatch) {
    const previous = group.scene_template_id;
    await save(patch);
    if (!("scene_template_id" in patch)) setNotice({ text: "Zapisano zmiany grupy" });
    else if (patch.scene_template_id !== previous) {
      setNotice({ text: "Zmieniono scenę grupy", undo: () => void undoScene(previous) });
    }
  }

  async function undoScene(previous: string | null) {
    setNotice(null);
    try {
      await save({ scene_template_id: previous });
      setNotice({ text: "Przywrócono poprzednią scenę" });
    } catch (err) {
      setNotice({ text: serverMessageOr(err, "Nie udało się przywrócić sceny — spróbuj ponownie") });
    }
  }

  return (
    <>
      <div className="@container mx-auto w-full max-w-250">
        <div className="flex flex-col gap-3.5 @3xl:grid @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @3xl:items-start @3xl:gap-6">
          <GroupHero group={group} onChangeScene={leader ? () => openSheet("scene") : undefined} />

          <div className="flex min-w-0 flex-col gap-3.5">
            <GroupIntro
              group={group}
              members={members}
              showFacts={leader === null}
              addTerm={leader}
              chat={isPrivate && mayBeOrganizer}
            />
            {organizerKnown && <NearestTerm group={group} term={nearestTerm} />}
            {leader && <GroupSettingsCard group={group} onOpen={openSheet} />}
          </div>

          {isPrivate && mayBeOrganizer && (
            <JoinCodeCard
              group={group}
              code={joinCode.code}
              status={joinCode.status}
              onRetry={joinCode.refetch}
              regenerate={joinCode.regenerate}
              termId={nearestTerm?.id ?? null}
            />
          )}
          <div className="min-w-0 @3xl:col-start-2 @3xl:row-span-2 @3xl:row-start-2">
            <GroupMembers members={members} />
          </div>
          <GroupLinks group={group} onDelete={leader ? () => setDeleting(true) : undefined} />
        </div>
      </div>

      {leader && open && (
        <GroupSettingSheet {...open} group={group} onSave={saveFromSheet} onClose={() => setOpen(null)} />
      )}
      {leader && deleting && <DeleteGroup group={group} panel={leader} onClose={() => setDeleting(false)} />}
      {leader && (
        <div role="status" className="fixed inset-x-4 bottom-[86px] z-[120] flex justify-center empty:hidden">
          {notice && (
            <div className="flex min-h-12 items-center gap-4 rounded-2xl bg-ink px-5 py-2 text-sm font-semibold text-on-ink shadow-lg">
              {notice.text}
              {notice.undo && (
                <button
                  type="button"
                  onClick={notice.undo}
                  className={`min-h-9 rounded px-1 font-extrabold text-accent-soft underline ${FOCUS}`}
                >
                  Cofnij
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** The scene on top: edge to edge on a phone, a card beside the settings on a
 * wide screen. The organizer edits it here when it is one of their own scenes. */
function GroupHero({ group, onChangeScene }: { group: GroupResponse; onChangeScene?: () => void }) {
  const isPrivate = group.visibility === "PRIVATE";
  const mine = useMyScenes(onChangeScene !== undefined).data.scenes;
  const ownScene = mine.find((scene) => scene.id === group.scene?.id && !scene.blocked) ?? null;
  return (
    <div className="-mx-[18px] -mt-[18px] bg-accent-soft px-4 pt-3 pb-4 @3xl:mx-0 @3xl:mt-0 @3xl:rounded-[28px] @3xl:p-4">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={viewPath("groups")}
          aria-label="Wróć do Moje grupy"
          className={`flex size-11 items-center justify-center rounded-full bg-paper text-ink ${FOCUS}`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-5"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <span
          className={`rounded-full px-3 py-1.5 text-[13px] font-extrabold ${
            isPrivate ? "bg-ink text-on-ink" : "bg-primary-soft text-primary-fg"
          }`}
        >
          {isPrivate ? "Prywatna" : "Publiczna"}
        </span>
      </div>
      <div className="mx-auto my-3 w-60 max-w-full @3xl:w-full">
        <GroupScene group={group} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-[15px] font-extrabold wrap-break-word text-ink">
          <span className="block text-[13px] font-semibold text-ink-soft">Scena spotkań</span>{" "}
          {group.scene ? `${group.scene.name} · ${seatCountLabel(group.scene.layout.seats.length)}` : "Bez sceny"}
        </p>
        {onChangeScene && (
          <div className="flex flex-wrap gap-2">
            {ownScene && (
              <Link
                to={sceneEditPath(ownScene.id, groupDetailsPath(group.id))}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-[15px] font-extrabold text-on-primary no-underline shadow-md ${FOCUS}`}
              >
                <span aria-hidden="true">✏️</span>
                Edytuj scenę
              </Link>
            )}
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={onChangeScene}
              className={`min-h-11 flex-none rounded-full bg-paper px-4 text-[15px] font-extrabold text-ink shadow-md ${FOCUS}`}
            >
              {group.scene ? "Zmień scenę" : "Wybierz scenę"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function GroupIntro({
  group,
  members,
  showFacts,
  addTerm,
  chat,
}: {
  group: GroupResponse;
  members: GroupMemberResponse[];
  /** The place, limit and price for a member; the organizer has them in the settings. */
  showFacts: boolean;
  /** The organizer's panel, for „+ Dodaj termin”. */
  addTerm: AppDataContextValue | null;
  chat: boolean;
}) {
  const terms = group.term_count ?? null;
  const summary = [
    members.length === 0
      ? "Brak uczestników"
      : `${members.length} ${pluralPl(members.length, "uczestnik", "uczestników", "uczestników")}`,
    terms !== null && `${terms} ${pluralPl(terms, "termin", "terminy", "terminów")}`,
    `od ${dayjs(group.created_at).format("D MMMM YYYY")}`,
  ];
  return (
    <div>
      <h1 className="font-serif text-[30px] leading-tight font-extrabold tracking-tight wrap-break-word text-ink @3xl:text-[40px]">
        {group.name}
      </h1>
      {group.description && (
        <p className="mt-1 text-[15px] leading-normal whitespace-pre-line text-ink-soft">{group.description}</p>
      )}
      <p className="mt-2 text-sm text-ink-soft">{summary.filter(Boolean).join(" · ")}</p>
      {showFacts && (
        <dl className="mt-3 flex flex-wrap gap-1.5 text-[13px] text-ink-soft">
          <Fact label="Miejsce">{group.default_location?.label ?? "Nie ustawiono"}</Fact>
          <Fact label="Ile osób">{group.default_capacity != null ? String(group.default_capacity) : "Bez limitu"}</Fact>
          {group.default_price && <Fact label="Cena terminu">{formatPrice(group.default_price)}</Fact>}
        </dl>
      )}
      {(addTerm || chat) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {addTerm && (
            <Link
              to={viewPath("add/term")}
              onClick={() => addTerm.selectTermGroup(group.id)}
              className={`${BUTTON} bg-primary text-on-primary`}
            >
              + Dodaj termin
            </Link>
          )}
          {chat && <GroupChatButton groupId={group.id} />}
        </div>
      )}
    </div>
  );
}

/** One fact chip: a quiet label and its value, kept as a term/description pair. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1 rounded-full border border-line bg-paper px-2.5 py-1">
      <dt>{label}:</dt>
      <dd className="font-bold text-ink">{children}</dd>
    </div>
  );
}

/** The organizer's way into the group chat. */
function GroupChatButton({ groupId }: { groupId: string }) {
  const { open, busy, error } = useOpenAndNavigate();
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => void open({ kind: "GROUP", id: groupId })}
        className={`${BUTTON} border-[1.5px] border-line bg-paper text-ink hover:border-line-strong disabled:opacity-60`}
      >
        Czat grupy
      </button>
      {error && (
        <p role="alert" className="w-full text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
    </>
  );
}

function NearestTerm({ group, term }: { group: GroupResponse; term: TermResponse | null }) {
  if (!term) {
    return (
      <p className="rounded-3xl border border-dashed border-line-strong px-4 py-3.5 text-sm text-ink-soft">
        Brak zaplanowanych terminów.
      </p>
    );
  }
  const day = dayjs(term.occurs_on.slice(0, 10));
  return (
    <Link
      to={termPublicPath(group, term.id)}
      className={`flex items-center gap-3.5 rounded-3xl border border-line bg-paper p-3.5 hover:border-line-strong ${FOCUS}`}
    >
      <span
        aria-hidden="true"
        className="flex size-14 flex-none flex-col items-center justify-center rounded-2xl bg-accent-soft text-accent-fg"
      >
        <b className="font-serif text-xl leading-none font-extrabold">{day.format("D")}</b>
        <span className="mt-0.5 text-xs font-extrabold">{day.format("MMM")}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-ink-soft">Najbliższy termin</span>{" "}
        <span className="block text-base font-extrabold text-ink">
          <span className="sr-only">{day.format("D MMMM")}</span>{" "}
          {[day.format("dddd"), termTime(term.occurs_on)].filter(Boolean).join(", ")}
        </span>{" "}
        {term.location && <span className="block text-[13px] wrap-break-word text-ink-soft">{term.location.label}</span>}
      </span>
      <span aria-hidden="true" className="flex-none text-lg text-ink-soft">
        ›
      </span>
    </Link>
  );
}

function GroupMembers({ members }: { members: GroupMemberResponse[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? members : members.slice(0, MEMBERS_SHOWN);
  return (
    <section aria-labelledby="group-members-title" className="rounded-3xl border border-line bg-paper px-4 pt-4 pb-2">
      <h2 id="group-members-title" className="font-serif text-[19px] font-extrabold text-ink">
        Uczestnicy
      </h2>
      {members.length === 0 ? (
        <p className="mt-2.5 mb-2 rounded-2xl border border-dashed border-line p-4 text-[13px] text-ink-soft">
          Nikt jeszcze nie zapisał się na żaden termin tej grupy.
        </p>
      ) : (
        <ul className="mt-1">
          {shown.map((m) => (
            <GroupMemberRow key={m.party_id} member={m} />
          ))}
        </ul>
      )}
      {members.length > MEMBERS_SHOWN && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className={`min-h-12 w-full rounded-xl border-t border-line text-[15px] font-extrabold text-primary-fg ${FOCUS}`}
        >
          {all ? "Pokaż mniej" : `Pokaż wszystkich (${members.length})`}
        </button>
      )}
    </section>
  );
}

/** The less used ways out of the page, then the delete. */
function GroupLinks({ group, onDelete }: { group: GroupResponse; onDelete?: () => void }) {
  const links = [
    onDelete && { to: groupStatsPath(group.id), label: "Statystyki grupy" },
    group.organizer_slug && { to: groupTermsPath(group.organizer_slug, group.id), label: "Wszystkie terminy grupy" },
    group.organizer_slug && { to: `/${group.organizer_slug}`, label: "Strona organizatora" },
  ].filter((link): link is { to: string; label: string } => typeof link === "object" && link !== null);
  if (links.length === 0) return null;
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-paper">
      {links.map(({ to, label }) => (
        <Link key={to} to={to} className={`${LINK_ROW} text-ink`}>
          {label}
          <span aria-hidden="true" className="text-lg text-ink-soft">
            ›
          </span>
        </Link>
      ))}
      {onDelete && (
        <button type="button" aria-haspopup="dialog" onClick={onDelete} className={`${LINK_ROW} text-danger`}>
          Usuń grupę
        </button>
      )}
    </div>
  );
}

function DeleteGroup({
  group,
  panel,
  onClose,
}: {
  group: GroupResponse;
  panel: AppDataContextValue;
  onClose: () => void;
}) {
  const navigate = useAppNavigate();
  const queryClient = useQueryClient();

  /** Rejects with the message `DeleteGroupDialog` shows inline. */
  async function confirm() {
    try {
      await deleteGroup(group.id);
    } catch (err) {
      throw new Error(serverMessageOr(err, "Nie udało się usunąć grupy. Spróbuj ponownie."));
    }
    navigate(viewPath("groups"), { replace: true });
    panel.showToast("Usunięto grupę");
    await Promise.all([panel.load({ silent: true }), queryClient.invalidateQueries({ queryKey: [MY_PLAN_KEY] })]);
  }

  return <DeleteGroupDialog group={group} onConfirm={confirm} onClose={onClose} />;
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
        <p className="text-[13px] text-ink-soft">
          {[member.family_name, `ostatnio ${dayjs(member.last_term_on).format("D MMMM YYYY")}`].filter(Boolean).join(" · ")}
        </p>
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
