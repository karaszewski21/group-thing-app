import { useMemo, useRef, useState } from "react";
import { Link } from "../../routing/navigation";
import { deleteGroup, type GroupResponse } from "../../api/groups";
import { serverMessageOr } from "../../api/problem";
import type { MyTermResponse } from "../../api/terms";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { CopyIcon, FamilyIcon, PencilIcon, TrashIcon } from "../../components/shared/appIcons";
import { useJoinCode } from "../../hooks/useJoinCode";
import { useMyTerms } from "../../hooks/useMyTerms";
import { groupDetailsPath, groupEditPath, groupTermsPath, viewPath } from "../../routing/paths";
import { formatPrice, termTime } from "../../utils/appHelpers";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { useAppData } from "../panel/appDataStore";
import { DeleteGroupDialog } from "./DeleteGroupDialog";
import { GroupScene } from "./GroupScene";
import { JoinCodeCard } from "./JoinCodeCard";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const ACTION_ROW = `flex min-h-13 w-full items-center gap-3 rounded-2xl px-3 text-left text-[15px] font-extrabold text-ink hover:bg-cream ${FOCUS}`;
const ACTION_ICON = "flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-cream text-ink-soft";

/** The soonest upcoming led term of each group, from the loaded pages (they
 * come latest date first, so the upcoming ones are in the first pages). */
function nextTermsByGroup(terms: MyTermResponse[]): Map<string, MyTermResponse> {
  const today = dayjs().format("YYYY-MM-DD");
  const next = new Map<string, MyTermResponse>();
  for (const term of terms) {
    if (term.occurs_on.slice(0, 10) < today) continue;
    const current = next.get(term.group_id);
    if (!current || term.occurs_on < current.occurs_on) next.set(term.group_id, term);
  }
  return next;
}

function nextLabel(term: MyTermResponse): string {
  const time = termTime(term.occurs_on);
  const day = dayjs(term.occurs_on.slice(0, 10)).format("dd D MMM");
  return time ? `${day} · ${time}` : day;
}

/** The „⋯” sheet of a led group: the join code of a private one, then
 * Edytuj, Uczestnicy i czat, the group's terms, the copy link and Usuń. */
function GroupActionsSheet({
  group,
  onClose,
  onDelete,
}: {
  group: GroupResponse;
  onClose: () => void;
  onDelete: () => void;
}) {
  const { showToast } = useAppData();
  const isPrivate = group.visibility === "PRIVATE";
  const joinCode = useJoinCode(group.id, { enabled: isPrivate });
  const termsHref = group.organizer_slug ? groupTermsPath(group.organizer_slug, group.id) : null;
  const subtitle = [isPrivate ? "Prywatna" : "Publiczna", group.default_location?.label].filter(Boolean).join(" · ");

  return (
    <ModalSheet title={group.name} subtitle={subtitle} onClose={onClose}>
      {isPrivate && (
        <div className="mb-3">
          <JoinCodeCard
            group={group}
            code={joinCode.code}
            status={joinCode.status}
            onRetry={joinCode.refetch}
            regenerate={joinCode.regenerate}
            termId={null}
          />
        </div>
      )}
      <div className="flex flex-col gap-0.5">
        <Link to={groupEditPath(group.id)} aria-label={`Edytuj grupę ${group.name}`} className={ACTION_ROW}>
          <span aria-hidden="true" className={ACTION_ICON}>
            <PencilIcon />
          </span>
          <span className="flex-1">Edytuj grupę</span>
          <span aria-hidden="true">›</span>
        </Link>
        <Link to={groupDetailsPath(group.id)} className={ACTION_ROW}>
          <span aria-hidden="true" className={ACTION_ICON}>
            <FamilyIcon />
          </span>
          <span className="flex-1">Uczestnicy i czat grupy</span>
          <span aria-hidden="true">›</span>
        </Link>
        {termsHref && (
          <>
            <Link to={termsHref} className={ACTION_ROW}>
              <span aria-hidden="true" className={ACTION_ICON}>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4.5 w-4.5"
                >
                  <rect x="3" y="5" width="18" height="16" rx="3" />
                  <path d="M3 10h18M8 3v4M16 3v4" />
                </svg>
              </span>
              <span className="flex-1">Wszystkie terminy grupy</span>
              <span aria-hidden="true">›</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(`${window.location.origin}${termsHref}`);
                showToast("Skopiowano link");
                onClose();
              }}
              className={ACTION_ROW}
            >
              <span aria-hidden="true" className={ACTION_ICON}>
                <CopyIcon />
              </span>
              Kopiuj link do grupy
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Usuń grupę ${group.name}`}
          aria-haspopup="dialog"
          className={`${ACTION_ROW} text-danger hover:bg-danger-soft`}
        >
          <span aria-hidden="true" className={`${ACTION_ICON} bg-danger-soft text-danger`}>
            <TrashIcon />
          </span>
          Usuń grupę
        </button>
      </div>
    </ModalSheet>
  );
}

function GroupCard({
  group,
  nextTerm,
  onMore,
  onAddTerm,
}: {
  group: GroupResponse;
  nextTerm: MyTermResponse | undefined;
  onMore: () => void;
  onAddTerm: () => void;
}) {
  const isPrivate = group.visibility === "PRIVATE";
  const facts = [
    group.default_location?.label,
    group.default_capacity != null ? `do ${group.default_capacity} miejsc` : null,
  ].filter(Boolean);

  return (
    <article className="flex gap-3.5 rounded-[24px] border border-line bg-paper p-3 @lg:gap-4 @lg:p-3.5">
      <div className="relative w-26 flex-none @lg:w-32">
        <GroupScene group={group} />
        <span
          className={`absolute top-1.5 left-1.5 rounded-full px-2 py-0.5 text-[11px] font-extrabold shadow-[0_2px_8px_-2px_rgba(19,38,29,0.35)] ${
            isPrivate ? "bg-ink text-on-ink" : "bg-paper text-primary-fg"
          }`}
        >
          {isPrivate ? "Prywatna" : "Publiczna"}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-1">
          <Link
            to={groupDetailsPath(group.id)}
            className={`min-w-0 flex-1 rounded text-ink hover:underline ${FOCUS}`}
          >
            <h3 className="font-serif text-lg leading-tight font-extrabold wrap-break-word @lg:text-xl">{group.name}</h3>
          </Link>
          <button
            type="button"
            aria-label={`Więcej: ${group.name}`}
            aria-haspopup="dialog"
            data-group-more={group.id}
            onClick={(event) => {
              // Safari does not focus a clicked button; the sheet captures the focused element as its opener.
              event.currentTarget.focus();
              onMore();
            }}
            className={`-mt-1 -mr-1 flex h-10 w-10 flex-none items-center justify-center rounded-full text-ink-soft hover:bg-cream hover:text-ink ${FOCUS}`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-4.5 w-4.5">
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
          </button>
        </div>
        {group.description && (
          <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-ink-soft">{group.description}</p>
        )}
        <p className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[12.5px] text-ink">
          {facts.map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
          <b className={group.default_price ? "text-ink" : "text-primary-fg"}>
            {group.default_price ? formatPrice(group.default_price) : "bezpłatne"}
          </b>
        </p>
        {nextTerm && (
          <p className="mt-2 self-start rounded-full bg-ink px-2.5 py-1 text-[11.5px] font-extrabold text-on-ink">
            Następny: {nextLabel(nextTerm)}
          </p>
        )}
        <div className="mt-auto flex gap-1.5 pt-2.5 @lg:gap-2 @lg:pt-3">
          <Link
            to={viewPath("add/term")}
            onClick={onAddTerm}
            aria-label={`Dodaj termin w grupie ${group.name}`}
            className={`flex min-h-9 flex-1 items-center justify-center rounded-full bg-primary px-2 text-[12.5px] font-extrabold whitespace-nowrap text-on-primary @lg:min-h-10 @lg:px-3 @lg:text-[13.5px] ${FOCUS}`}
          >
            + Termin
          </Link>
          <Link
            to={groupDetailsPath(group.id)}
            className={`flex min-h-9 flex-1 items-center justify-center rounded-full border-[1.5px] border-line px-2 text-[12.5px] font-extrabold whitespace-nowrap text-ink hover:border-line-strong @lg:min-h-10 @lg:px-3 @lg:text-[13.5px] ${FOCUS}`}
          >
            Szczegóły<span className="sr-only"> grupy {group.name}</span> ›
          </Link>
        </div>
      </div>
    </article>
  );
}

/** `/groups` ("Moje grupy"): the groups the caller leads as cards with their
 * scene, facts and next term, „+ Termin” straight into the term form with the
 * group picked, and the rest (join code, edit, members, delete) behind „⋯”.
 * Their terms stay on `/meetings`. */
export function GroupsView() {
  const { myGroups, load, showToast, selectTermGroup } = useAppData();
  const led = useMyTerms("led");
  const nextTerms = useMemo(() => nextTermsByGroup(led.terms), [led.terms]);
  const [sheetGroup, setSheetGroup] = useState<GroupResponse | null>(null);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<GroupResponse | null>(null);
  const deleteFailedRef = useRef(false);

  /** Rejects with the message `DeleteGroupDialog` shows inline. */
  async function confirmDeleteGroup(groupId: string) {
    try {
      await deleteGroup(groupId);
    } catch (err) {
      deleteFailedRef.current = true;
      throw new Error(serverMessageOr(err, "Nie udało się usunąć grupy. Spróbuj ponownie."));
    }
    deleteFailedRef.current = false;
    showToast("Usunięto grupę");
    await load({ silent: true });
    setPendingDeleteGroup(null);
  }

  /** After a failed attempt the group may already be gone (404/403), so re-read. */
  function closeDeleteDialog() {
    setPendingDeleteGroup(null);
    if (deleteFailedRef.current) {
      deleteFailedRef.current = false;
      void load({ silent: true });
    }
  }

  const hasGroups = myGroups.length > 0;
  return (
    <div className="@container mx-auto w-full max-w-240">
      <div className="mt-1.5 mb-4 flex items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[28px] leading-tight font-extrabold tracking-tight text-ink @2xl:text-[36px]">
            Moje grupy
          </h1>
        </div>
        {hasGroups && (
          <Link
            to={viewPath("groups/new")}
            className={`flex min-h-11 flex-none items-center rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary ${FOCUS}`}
          >
            + Dodaj grupę
          </Link>
        )}
      </div>

      {!hasGroups ? (
        <section className="flex flex-col items-center rounded-[28px] border border-line bg-paper px-5 py-6 text-center">
          <h2 className="font-serif text-[22px] font-extrabold text-ink">Załóż swoją pierwszą grupę</h2>
          <p className="mt-1.5 max-w-90 text-sm leading-normal text-ink-soft">
            Nie masz jeszcze żadnej grupy. Załóż pierwszą, żeby dodać termin.
          </p>
          <ol className="mt-4 flex w-full max-w-90 flex-col gap-2.5 text-left text-sm text-ink">
            {[
              ["Nazwa i miejsce", "gdzie się spotykacie"],
              ["Publiczna albo prywatna", "prywatna tylko z kodem"],
              ["Pierwszy termin", "i zapraszasz ludzi"],
            ].map(([title, hint], index) => (
              <li key={title} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-primary-soft text-[13px] font-extrabold text-primary-fg"
                >
                  {index + 1}
                </span>
                <span>
                  <b>{title}</b> — {hint}
                </span>
              </li>
            ))}
          </ol>
          <Link
            to={viewPath("groups/new")}
            className={`mt-5 flex min-h-12 w-full max-w-90 items-center justify-center rounded-full bg-primary text-base font-extrabold text-on-primary ${FOCUS}`}
          >
            + Załóż grupę
          </Link>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3 @3xl:grid-cols-2 @3xl:gap-4">
          {myGroups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              nextTerm={nextTerms.get(group.id)}
              onMore={() => setSheetGroup(group)}
              onAddTerm={() => selectTermGroup(group.id)}
            />
          ))}
        </div>
      )}

      {sheetGroup && (
        <GroupActionsSheet
          group={sheetGroup}
          onClose={() => setSheetGroup(null)}
          onDelete={() => {
            // The delete dialog returns the focus to its opener; the sheet's
            // button is about to go, so hand it the group's „⋯” first.
            document.querySelector<HTMLElement>(`[data-group-more="${sheetGroup.id}"]`)?.focus();
            setSheetGroup(null);
            setPendingDeleteGroup(sheetGroup);
          }}
        />
      )}
      {pendingDeleteGroup && (
        <DeleteGroupDialog
          group={pendingDeleteGroup}
          onConfirm={() => confirmDeleteGroup(pendingDeleteGroup.id)}
          onClose={closeDeleteDialog}
        />
      )}
    </div>
  );
}
