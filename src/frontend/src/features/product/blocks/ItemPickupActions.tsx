"use client";

import { useId, useState, type ReactNode } from "react";
import type { ItemContextOptionResponse, ItemLocationResponse } from "../../../api/itemActions";
import { ChevronRightIcon } from "../../../components/shared/appIcons";
import { ToastPill } from "../../../components/shared/ToastPill";
import dayjs from "../../../utils/dayjs";
import { BTN_GHOST, BTN_LG } from "../../../components/shared/uiStyles";
import { Link } from "../../../routing/navigation";
import { useToast } from "../../../components/shared/useToast";
import {
  isPersonalSwapAccept,
  PERSONAL_SWAP_ACCEPTED_MESSAGE,
  type SwapProposalOfferResponse,
} from "../../../api/termItemListings";
import { useReservationSettlement, type UseReservationSettlementResult } from "../../../hooks/useReservationSettlement";
import { useWantsMatchingItem } from "../../../hooks/useWantsMatchingItem";
import { AuthSheet } from "../../auth/AuthSheet";
import { useAccountGate } from "../../auth/useAccountGate";
import { SwapAcceptSuccessSheet } from "../../items/SwapAcceptSuccessSheet";
import { CloseWantSheet } from "../../wanted/CloseWantSheet";
import { ChooseContextSheet } from "../ChooseContextSheet";
import type { ItemActionsView } from "../itemActionsViewState";
import { useItemPage } from "../ItemPageContext";
import { CARD_HINT, FIELD_LABEL, ITEM_ACCOUNT_MESSAGE } from "../itemPageShared";
import { MyProposalCard } from "../MyProposalCard";
import { PartyReservationActions } from "../PartyReservationActions";
import { PersonalPickupSheet } from "../PersonalPickupSheet";
import { POINTS_ACTION, PointsReservationSheet } from "../PointsReservationSheet";
import { SwapProposalList } from "../SwapProposalList";
import { SwapProposeDialog } from "../SwapProposeDialog";
import { TakeSuccessSheet } from "../TakeSuccessSheet";
import { useItemTake } from "../useItemTake";

type ChooseView = Extract<ItemActionsView, { kind: "choose" }>;
type AnonymousView = Extract<ItemActionsView, { kind: "anonymous" }>;
type ItemTake = ReturnType<typeof useItemTake>;

const BLOCKABLE = "aria-disabled:cursor-not-allowed aria-disabled:opacity-60";
const OUTLINE_ACTION = `${BTN_GHOST} ${BTN_LG} ${BLOCKABLE} mt-2.5 block w-full border-primary text-center text-primary-fg no-underline`;
const GHOST_ACTION = `${BTN_GHOST} ${BTN_LG} mt-2.5 block w-full text-center text-ink no-underline`;
const BUY_ACTION = `${POINTS_ACTION} ${BTN_LG} mt-2.5 block w-full text-center no-underline`;
const POINTS_NOTE = "Punkty zostaną zablokowane do odbioru. Spalimy je dopiero, gdy potwierdzisz odbiór.";
/** The pickup card: raised above the page so it reads as the place to decide. */
const PICKUP_CARD =
  "mt-4 rounded-[28px] border border-line bg-paper p-5 shadow-[0_18px_40px_-28px_rgba(19,38,29,0.35)]";
const CHOICE =
  "flex w-full items-center gap-3 rounded-[20px] border-[1.5px] border-line bg-paper py-2.5 pr-3 pl-2.5 text-left transition-colors hover:border-primary hover:bg-primary-soft/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:border-line aria-disabled:bg-cream";

function buyLabel(pointsPrice: number | null): string {
  return pointsPrice === null ? "Biorę za punkty" : `Biorę za ${pointsPrice} pkt`;
}

const TITLES: Partial<Record<ItemActionsView["kind"], string>> = {
  own: "Rezerwacja",
  reserved: "Rezerwacja",
  proposed: "Twoja propozycja",
};

/** Ends a sentence with a full stop unless the name already brings one ("Anna K."). */
function sentenceEnd(text: string): string {
  return text.endsWith(".") ? text : `${text}.`;
}

function sectionTitle(view: ItemActionsView): string {
  if (view.kind === "own" && view.proposals.length > 0) return `Propozycje zamiany (${view.proposals.length})`;
  return TITLES[view.kind] ?? "Jak chcesz odebrać?";
}

/** The offer being accepted, kept until the accept fails or its sheet closes. */
interface AcceptingOffer {
  offeredName: string;
  hadOtherOffers: boolean;
}

/** Settling pending swap proposals on the page: the owner's accept and
 * reject, the proposer's withdraw. */
interface ProposalSettlement {
  settlement: UseReservationSettlementResult;
  accept: (offer: SwapProposalOfferResponse, total: number) => void;
  reject: (offer: SwapProposalOfferResponse) => Promise<string | null>;
  withdraw: (proposalId: string) => Promise<string | null>;
}

/** "Jak chcesz odebrać?": one body per actions view. The reservation flow
 * (`useItemTake`) lives here, not in the "choose" body, because its swap
 * dialog, success sheet and toast must outlive the switch to "reserved"
 * that a successful reservation causes. The personal pickup sheet's
 * "Piszę do" opens the ITEM chat without reserving; a chat failure shows
 * under "Napisz o przedmiocie". The owner
 * sees the section only for a reservation they take part in. After a take
 * the viewer's active wants matching the item are looked up, and the
 * closing prompt opens once the success sheet is gone. The POINTS sheet
 * lives here too and reads the current price from the actions, so „Odśwież”
 * shows a changed price. */
export function ItemPickupActions() {
  const { item, view, isLoggedIn, actions } = useItemPage();
  const { toast, showToast } = useToast();
  const take = useItemTake({ isLoggedIn, refetch: actions.refetch, showToast });
  const takenItemId = isLoggedIn ? take.takenItemId : null;
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [promptFor, setPromptFor] = useState(takenItemId);
  if (promptFor !== takenItemId) {
    setPromptFor(takenItemId);
    setPromptDismissed(false);
  }
  const matchedWants = useWantsMatchingItem(promptDismissed ? null : takenItemId).data;
  const showClosePrompt = !promptDismissed && matchedWants.length > 0 && !take.takeSuccess;
  const pointsPrice = actions.data?.points_price ?? null;
  const settlement = useReservationSettlement(actions.refetch);
  const [notice, setNotice] = useState<string | null>(null);
  const [accepting, setAccepting] = useState<AcceptingOffer | null>(null);
  const accepted = accepting !== null ? settlement.accepted : null;
  const personalAccepted = accepted !== null && isPersonalSwapAccept(accepted);

  const proposals: ProposalSettlement = {
    settlement,
    accept: (offer, total) => {
      setNotice(null);
      setAccepting({ offeredName: offer.offered_product_name, hadOtherOffers: total > 1 });
      void settlement.accept(offer.id).then((failure) => {
        if (failure !== null) setAccepting(null);
      });
    },
    reject: async (offer) => {
      setNotice(null);
      const failure = await settlement.reject(offer.id);
      if (failure === null) setNotice(`Odrzucono propozycję od ${sentenceEnd(offer.proposer_display_name)}`);
      return failure;
    },
    withdraw: async (proposalId) => {
      setNotice(null);
      const failure = await settlement.withdraw(proposalId);
      if (failure === null) setNotice("Wycofano propozycję zamiany.");
      return failure;
    },
  };

  const showSection =
    view.kind !== "hidden" &&
    view.kind !== "unavailable" &&
    !(view.kind === "own" && !view.partyReservation && view.proposals.length === 0);
  const statusLine = personalAccepted ? PERSONAL_SWAP_ACCEPTED_MESSAGE : notice;

  return (
    <>
      {/* A settled proposal leaves its list or card, so its feedback sits above the section. */}
      {statusLine && (
        <p role="status" className="mt-4 rounded-2xl bg-primary-soft px-3.5 py-2.5 text-[13px] font-bold text-primary-fg">
          {statusLine}
        </p>
      )}
      {showSection && (
        <section
          className={PICKUP_CARD}
          aria-labelledby="item-pickup-heading"
          aria-busy={view.kind === "loading" ? true : undefined}
        >
          <h3 id="item-pickup-heading" className={FIELD_LABEL}>
            {sectionTitle(view)}
          </h3>
          <PickupBody view={view} take={take} proposals={proposals} />
        </section>
      )}
      {accepted !== null && accepting !== null && !personalAccepted && (
        <SwapAcceptSuccessSheet
          swap={{
            myItemName: item.name,
            offeredName: accepting.offeredName,
            occursOn: accepted.term_occurs_on,
            groupName: accepted.group_name,
            groupId: accepted.group_id,
            termId: accepted.term_id,
            eventId: accepted.event_id ?? null,
            eventSlug: accepted.event_slug ?? null,
            itemId: item.id,
            hadOtherOffers: accepting.hadOtherOffers,
          }}
          onClose={() => setAccepting(null)}
        />
      )}
      {take.swap.itemId !== null && (
        <SwapProposeDialog
          availableItems={take.swap.availableItems}
          offeredItemId={take.swap.offeredItemId}
          onOfferedItemChange={take.swap.setOfferedItemId}
          listingProductName={item.name}
          onConfirm={() => take.swap.confirm(item.id)}
          onCancel={take.swap.cancel}
          busy={take.busyItemId === item.id}
        />
      )}
      {take.points.itemId === item.id && take.points.target !== null && pointsPrice !== null && (
        <PointsReservationSheet
          itemName={item.name}
          price={pointsPrice}
          target={take.points.target}
          locationName={actions.data?.location?.locality.name ?? null}
          busy={take.busyItemId === item.id}
          error={take.points.error}
          onConfirm={() => take.points.confirm(item.id, pointsPrice)}
          onRefresh={() => void take.points.refresh()}
          onClose={take.points.cancel}
        />
      )}
      {take.takeSuccess && (
        <TakeSuccessSheet
          itemId={take.takeSuccess.itemId}
          itemName={take.takeSuccess.itemName}
          target={take.takeSuccess.target}
          onClose={take.closeTakeSuccess}
        />
      )}
      {showClosePrompt && <CloseWantSheet wants={matchedWants} onClose={() => setPromptDismissed(true)} />}
      {/* The prompt's buttons sit where the toast floats; the page already shows the reservation. */}
      <ToastPill message={showClosePrompt ? "" : toast} />
    </>
  );
}

function PickupBody({ view, take, proposals }: { view: ItemActionsView; take: ItemTake; proposals: ProposalSettlement }) {
  const { item, actions } = useItemPage();
  const counterpartyName = item.status.counterparty_label;
  switch (view.kind) {
    case "hidden":
    case "unavailable":
      return null;
    case "loading":
      return <div className="mt-2.5 h-10 animate-pulse rounded-2xl bg-cream" />;
    case "error":
      return (
        <>
          <div role="alert" className="mt-1.5">
            <p className="text-[13px] font-bold text-danger">Nie udało się wczytać akcji</p>
            <p className={CARD_HINT}>{view.message}</p>
          </div>
          <button type="button" onClick={() => void actions.refetch()} className={GHOST_ACTION}>
            Spróbuj ponownie
          </button>
        </>
      );
    case "own":
      return (
        <>
          {view.proposals.length > 0 && (
            <SwapProposalList
              itemId={item.id}
              proposals={view.proposals}
              busy={proposals.settlement.busy}
              error={proposals.settlement.error}
              onAccept={(offer) => proposals.accept(offer, view.proposals.length)}
              onReject={proposals.reject}
            />
          )}
          {view.partyReservation && (
            <PartyReservationActions
              party={view.partyReservation}
              counterpartyName={counterpartyName}
              refetch={actions.refetch}
              ownerItemId={item.id}
            />
          )}
        </>
      );
    case "proposed":
      return (
        <MyProposalCard
          proposal={view.myProposal}
          ownerName={view.owner.display_name}
          busy={proposals.settlement.busy}
          error={proposals.settlement.error}
          onWithdraw={() => proposals.withdraw(view.myProposal.id)}
        />
      );
    case "reserved":
      return view.partyReservation ? (
        <PartyReservationActions
          party={view.partyReservation}
          counterpartyName={counterpartyName}
          refetch={actions.refetch}
        />
      ) : (
        <TakenActions />
      );
    case "anonymous":
      return view.mode === "POINTS" ? <AnonymousPointsActions view={view} /> : <AnonymousActions view={view} />;
    case "choose":
      return view.mode === "POINTS" ? (
        <PointsChooseActions view={view} take={take} />
      ) : (
        <ChooseActions view={view} take={take} />
      );
  }
}

/** One way to pick the item up, as a large button: a visual on the left,
 * the action and what it means under it. Blocked (`aria-disabled`, still
 * focusable) it shows, and is described by, why instead. */
function PickupChoice({
  title,
  visual,
  details,
  hint,
  busy = false,
  onChoose,
}: {
  title: string;
  visual: ReactNode;
  details: ReactNode;
  hint: string | null;
  busy?: boolean;
  onChoose: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const blocked = hint !== null;
  return (
    <button
      type="button"
      disabled={busy}
      aria-disabled={!busy && blocked ? true : undefined}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClick={() => {
        if (!blocked) onChoose();
      }}
      className={CHOICE}
    >
      <span className={blocked ? "opacity-50" : ""}>{visual}</span>
      <span className="min-w-0 flex-1">
        <span id={titleId} className="block text-[15px] font-extrabold text-ink">
          {title}
        </span>
        <span id={descriptionId} className="mt-0.5 block text-[13px] leading-snug wrap-break-word text-ink-soft">
          {hint ?? details}
        </span>
      </span>
      {!blocked && (
        <span className="text-ink-soft">
          <ChevronRightIcon />
        </span>
      )}
    </button>
  );
}

const VISUAL_TILE = "flex h-14 w-13 flex-none flex-col items-center justify-center rounded-2xl";

function PersonalVisual() {
  return (
    <span aria-hidden="true" className={`${VISUAL_TILE} bg-primary-soft text-primary-fg`}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </svg>
    </span>
  );
}

const ROW =
  "flex min-h-14 w-full items-center gap-2.5 py-1.75 pr-2.5 pl-2 text-left text-ink no-underline transition-colors hover:bg-primary-soft/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60";
const ROW_PILL = "flex-none rounded-full px-3 py-1.5 text-[12.5px] font-extrabold whitespace-nowrap";
/** Rows shown before „Pokaż jeszcze”. */
const VISIBLE_CONTEXTS = 3;

/** One upcoming term or event as one compact tap target: the day, the name,
 * the time and place. One the viewer attends reserves there, „Odbiorę tu”;
 * one they do not leads to its page to sign up first, „Zapisz się”; for a
 * guest every row just opens its page, „Zobacz”. */
function ContextChoice({
  context,
  anonymous,
  busy,
  onChoose,
}: {
  context: ItemContextOptionResponse;
  anonymous: boolean;
  busy: boolean;
  onChoose: (context: ItemContextOptionResponse) => void;
}) {
  const canReserve = !anonymous && context.eligible;
  const linkLabel = anonymous ? "Zobacz" : "Zapisz się";
  const date = dayjs(context.starts_at);
  const name = `${context.name}${context.kind === "EVENT" ? " (wydarzenie)" : ""}`;
  const when = `${date.format("ddd D MMM")}, ${date.format("HH:mm")}`;
  const meta = [date.format("HH:mm"), context.location_name, !anonymous && context.eligible ? "jesteś zapisany(-a)" : null]
    .filter(Boolean)
    .join(" · ");
  const body = (
    <>
      <span
        aria-hidden="true"
        className={`flex h-10.5 w-10 flex-none flex-col items-center justify-center rounded-xl leading-none ${canReserve ? "bg-primary text-on-primary" : "bg-primary-soft text-primary-fg"}`}
      >
        <span className="font-serif text-[17px] font-extrabold">{date.format("D")}</span>
        <span className="mt-0.5 text-[9.5px] font-extrabold uppercase">{date.format("ddd")}</span>
      </span>
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block truncate text-sm font-extrabold">{name}</span>
        <span className="block truncate text-[12.5px] text-ink-soft">{meta}</span>
      </span>
    </>
  );
  return (
    <li className="border-t border-line first:border-t-0">
      {canReserve ? (
        <button
          type="button"
          disabled={busy}
          aria-label={`Odbiorę tu: ${name}, ${when}`}
          onClick={() => onChoose(context)}
          className={ROW}
        >
          {body}
          <span aria-hidden="true" className={`${ROW_PILL} bg-primary text-on-primary`}>
            Odbiorę tu
          </span>
        </button>
      ) : (
        <Link to={context.path} aria-label={`${linkLabel}: ${name}, ${when}`} className={ROW}>
          {body}
          <span aria-hidden="true" className={`${ROW_PILL} border-[1.5px] border-primary text-primary-fg`}>
            {linkLabel}
          </span>
        </Link>
      )}
    </li>
  );
}

/** The owner's upcoming terms and events, soonest first, the first few with
 * the rest behind „Pokaż jeszcze”. Nothing when there are none. */
function ContextChoices({
  contexts,
  anonymous,
  busy,
  onChoose,
}: {
  contexts: ItemContextOptionResponse[];
  anonymous: boolean;
  busy: boolean;
  onChoose: (context: ItemContextOptionResponse) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (contexts.length === 0) return null;
  const hidden = expanded ? 0 : Math.max(contexts.length - VISIBLE_CONTEXTS, 0);
  return (
    <>
      <ul aria-label="Terminy i wydarzenia" className="mt-3 overflow-hidden rounded-[20px] border-[1.5px] border-line">
        {contexts.slice(0, contexts.length - hidden).map((context) => (
          <ContextChoice
            key={`${context.kind}-${context.id}`}
            context={context}
            anonymous={anonymous}
            busy={busy}
            onChoose={onChoose}
          />
        ))}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-2 text-[13px] font-extrabold text-primary-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          {`Pokaż jeszcze ${hidden}`}
        </button>
      )}
      <p aria-hidden="true" className="mt-3 flex items-center gap-3 text-xs font-bold text-ink-soft">
        <span className="h-px flex-1 bg-line" />
        albo
        <span className="h-px flex-1 bg-line" />
      </p>
    </>
  );
}

function personalDetails(location: ItemLocationResponse | null): string {
  return location ? `${location.locality.name} · umówicie się na czacie` : "Miejsce ustalicie na czacie";
}

/** Both pickup choices open the login sheet. */
function AnonymousActions({ view }: { view: AnonymousView }) {
  const gate = useAccountGate(false);
  const upcoming = view.contexts.filter((context) => !context.has_started);
  return (
    <>
      <ContextChoices contexts={upcoming} anonymous busy={false} onChoose={() => gate.open()} />
      <div className="mt-3 flex flex-col gap-2">
        <PickupChoice
          title="Odbiorę osobiście"
          visual={<PersonalVisual />}
          details={personalDetails(view.location)}
          hint={null}
          onChoose={() => gate.open()}
        />
      </div>
      {gate.isOpen && <AuthSheet message={ITEM_ACCOUNT_MESSAGE} onClose={gate.close} />}
    </>
  );
}

/** „Biorę za N pkt” for a guest opens the login sheet. */
function AnonymousPointsActions({ view }: { view: AnonymousView }) {
  const gate = useAccountGate(false);
  return (
    <>
      <button type="button" onClick={() => gate.open()} className={BUY_ACTION}>
        {buyLabel(view.pointsPrice)}
      </button>
      <p className={CARD_HINT}>{POINTS_NOTE}</p>
      {gate.isOpen && <AuthSheet message={ITEM_ACCOUNT_MESSAGE} onClose={gate.close} />}
    </>
  );
}

/** Why „Biorę za N pkt” is blocked, or `null` when it is not. */
function pointsBlockedHint(view: ChooseView, reachable: boolean): string | null {
  if (view.pointsPrice === null) return "Cena tej rzeczy jest niedostępna — odśwież stronę.";
  if (reachable) return null;
  if (view.location === null) {
    return `${view.owner.display_name} nie ustawił(a) jeszcze miejsca odbioru — napisz na czacie, żeby się umówić.`;
  }
  return "Nie macie wspólnego terminu ani wydarzenia, a odbiór osobisty nie jest dostępny.";
}

/** „Biorę za N pkt”: a personal pickup goes straight to the points sheet,
 * otherwise the context picker comes first; with both, „Wybieram termin”
 * offers the picker as well. Blocked (`aria-disabled`, with why) when there
 * is neither. */
function PointsChooseActions({ view, take }: { view: ChooseView; take: ItemTake }) {
  const { item } = useItemPage();
  const [picking, setPicking] = useState(false);
  const hintId = useId();
  const busy = take.busyItemId === item.id;
  const personal = view.location !== null && view.personalPickup;
  const withContext = view.eligibleContexts.length > 0;
  const hint = pointsBlockedHint(view, personal || withContext);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        aria-disabled={!busy && hint !== null ? true : undefined}
        aria-describedby={hint !== null ? hintId : undefined}
        onClick={() => {
          if (hint !== null) return;
          if (personal) take.take(item.id, "POINTS", { kind: "PERSONAL" });
          else setPicking(true);
        }}
        className={BUY_ACTION}
      >
        {buyLabel(view.pointsPrice)}
      </button>
      {personal && withContext && hint === null && (
        <button type="button" disabled={busy} onClick={() => setPicking(true)} className={OUTLINE_ACTION}>
          Wybieram termin
        </button>
      )}
      <p id={hint !== null ? hintId : undefined} className={CARD_HINT}>
        {hint ?? POINTS_NOTE}
      </p>
      {picking && (
        <ChooseContextSheet
          ownerName={view.owner.display_name}
          mode={view.mode}
          contexts={view.eligibleContexts}
          onClose={() => setPicking(false)}
          onConfirm={(context) => {
            setPicking(false);
            take.take(item.id, "POINTS", context);
          }}
        />
      )}
    </>
  );
}

/** "Odbiorę osobiście" and "Wybieram termin" with their confirmation
 * sheets. A blocked action stays focusable (`aria-disabled`) so its hint
 * reaches keyboard and screen-reader users; only a running reservation
 * disables it natively. */
function ChooseActions({ view, take }: { view: ChooseView; take: ItemTake }) {
  const { item, chat } = useItemPage();
  const [personalOpen, setPersonalOpen] = useState(false);
  const busy = take.busyItemId === item.id;
  const personalHint =
    view.location === null
      ? `${view.owner.display_name} nie ustawił(a) jeszcze miejsca odbioru — napisz na czacie, żeby się umówić.`
      : !view.personalPickup
        ? "Odbiór osobisty nie jest dostępny dla tej rzeczy."
        : null;
  const upcoming = view.contexts.filter((context) => !context.has_started);
  return (
    <>
      {view.pendingProposals > 0 && (
        <p className={CARD_HINT}>Dostępna · inni też zaproponowali zamianę — właściciel wybierze jedną.</p>
      )}
      <ContextChoices
        contexts={upcoming}
        anonymous={false}
        busy={busy}
        onChoose={(context) => take.take(item.id, view.mode, context)}
      />
      <div className="mt-3 flex flex-col gap-2">
        <PickupChoice
          title="Odbiorę osobiście"
          visual={<PersonalVisual />}
          details={personalDetails(view.location)}
          hint={personalHint}
          busy={busy}
          onChoose={() => setPersonalOpen(true)}
        />
      </div>
      {personalOpen && view.location && (
        <PersonalPickupSheet
          ownerName={view.owner.display_name}
          itemName={item.name}
          locationName={view.location.locality.name}
          mode={view.mode}
          onClose={() => setPersonalOpen(false)}
          onConfirm={() => {
            setPersonalOpen(false);
            take.take(item.id, view.mode, { kind: "PERSONAL" });
          }}
          onMessage={() => {
            setPersonalOpen(false);
            void chat.open({ kind: "ITEM", id: item.id });
          }}
        />
      )}
    </>
  );
}

/** Both reserve actions for a viewer outside someone else's reservation:
 * focusable but blocked (`aria-disabled`), described by why. */
function TakenActions() {
  return (
    <>
      <p className="mt-3 flex min-h-13 items-center justify-center rounded-full bg-cream text-[15px] font-extrabold text-ink-soft">
        Już zarezerwowana
      </p>
      <p className={`${CARD_HINT} text-center`}>
        Ktoś już zarezerwował tę rzecz. Jeśli rezerwacja zostanie anulowana, znów będzie dostępna.
      </p>
    </>
  );
}
