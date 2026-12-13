import { Fragment, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, useAppParams } from "../../routing/navigation";
import type { ConversationKind, ConversationResponse, MessageResponse, ReadOnlyReason } from "../../api/conversations";
import { Avatar } from "../../components/shared/Avatar";
import { useConversation } from "../../hooks/useConversation";
import { useThread } from "../../hooks/useThread";
import { INBOX_PATH } from "../../routing/messagesPaths";
import { itemPagePath } from "../product/useItemRoutes";
import { pluralPl } from "../../utils/plural";
import { MessageBubble } from "./MessageBubble";
import { MessageComposer } from "./MessageComposer";
import { ReadOnlyBanner } from "./ReadOnlyBanner";
import { ThreadActionsMenu } from "./ThreadActionsMenu";
import { formatDaySeparator, localDayKey } from "./messageTime";
import { resolveThreadView, type ThreadContentView } from "./threadViewState";
import { useThreadReadMarker } from "./useThreadReadMarker";

/** Within this distance of the bottom the list follows new messages. */
const STICK_TO_BOTTOM_PX = 48;

/** Both 1:1 kinds: one counterpart, no sender names, the „⋯” menu. */
type OneToOneKind = "ITEM" | "TERM_ORG";

const CHAT_LABEL: Record<Exclude<ConversationKind, OneToOneKind>, string> = {
  TERM: "czat terminu",
  GROUP: "czat grupy",
  EVENT: "czat wydarzenia",
};

/** The header line a read-only reason puts in place of the usual one;
 * `null` keeps it. ARCHIVED in a 1:1 chat is a „ · w archiwum” suffix instead. */
const HEADER_LINE: Record<NonNullable<ReadOnlyReason>, string | null> = {
  GROUP_DELETED: "Grupa usunięta",
  GROUP_PUBLIC: "Grupa publiczna",
  CHAT_BANNED: null,
  ORGANIZER_CHANGED: "Organizator się zmienił",
  BLOCKED_BY_ME: null,
  BLOCKED: null,
  ARCHIVED: "W archiwum",
};

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

type Thread = ReturnType<typeof useThread>;

/** One conversation (`/messages/:conversationId`, a panel view), filling the
 * frame between the top bar and the tab bar: header, scrolling messages and
 * the composer (or the read-only banner). */
export function ThreadPage() {
  const { conversationId = "" } = useAppParams();
  const conversation = useConversation(conversationId);
  // A conversation known to be missing or off-limits stops the 5 s poll.
  const thread = useThread(conversationId, { poll: !conversation.notFound && !conversation.denied });
  const view = resolveThreadView({ conversation, thread });
  const last = thread.items.at(-1);
  useThreadReadMarker(view.kind, last?.id ?? null, last?.is_mine ?? false, thread.markRead);

  const { send } = thread;
  const { refetch: refetchConversation } = conversation;
  // A send can fail because the chat just became read-only (409); reloading
  // the header lets the banner replace the composer.
  const sendAndRefresh = useCallback(
    async (body: string) => {
      try {
        await send(body);
      } catch (err) {
        void refetchConversation();
        throw err;
      }
    },
    [send, refetchConversation],
  );

  switch (view.kind) {
    case "loading":
      return <ThreadLoading />;
    case "notFound":
      return <ThreadUnavailable message="Nie znaleziono rozmowy." />;
    case "denied":
      return <ThreadUnavailable message="Nie masz dostępu do tej rozmowy." />;
    case "error":
      return (
        <ThreadError
          message={view.message}
          onRetry={() => void Promise.all([conversation.refetch(), thread.refetch()])}
        />
      );
    case "readOnly":
    case "ready":
      return <ThreadContent view={view} thread={thread} send={sendAndRefresh} />;
  }
}

function ThreadContent({
  view,
  thread,
  send,
}: {
  view: ThreadContentView;
  thread: Thread;
  send: (body: string) => Promise<void>;
}) {
  const { conversation } = view;
  const showSender = conversation.kind !== "ITEM" && conversation.kind !== "TERM_ORG";
  return (
    <>
      <ThreadHeader conversation={conversation} />
      <MessageList thread={thread} showSender={showSender} />
      {view.kind === "readOnly" ? (
        <ReadOnlyBanner conversation={conversation} reason={view.reason} />
      ) : (
        <MessageComposer send={send} />
      )}
    </>
  );
}

function ThreadHeader({ conversation }: { conversation: ConversationResponse }) {
  const item = conversation.item;
  const groupName = conversation.group_name ?? conversation.title;
  const reason = conversation.read_only_reason;
  const kind = conversation.kind;
  const oneToOne = kind === "ITEM" || kind === "TERM_ORG";
  const counterpart = conversation.counterpart_name ?? "";

  let title: ReactNode;
  let subtitle: ReactNode;
  if (oneToOne) {
    if (kind === "ITEM") {
      title = item?.deleted ? (
        <>
          {item.name} <span className="font-semibold text-ink-soft">(usunięte)</span>
        </>
      ) : (
        (item?.name ?? conversation.title)
      );
    } else {
      title = `${groupName} · pytanie o termin`;
    }
    const replaced = reason !== null && reason !== "ARCHIVED" ? HEADER_LINE[reason] : null;
    const counterpartLine = `Rozmowa z: ${counterpart}${conversation.counterpart_is_organizer ? " (organizator)" : ""}${
      reason === "ARCHIVED" ? " · w archiwum" : ""
    }`;
    const itemLink = kind === "ITEM" && item && !item.deleted ? item : null;
    // The counterpart's name truncates first so the item link stays visible.
    subtitle = replaced ?? (
      <span className="flex min-w-0">
        <span className="min-w-0 truncate">{counterpartLine}</span>
        {itemLink && (
          <>
            <span className="shrink-0 whitespace-pre">{" · "}</span>
            <Link
              to={itemPagePath(itemLink.owner_slug, itemLink.id)}
              className={`shrink-0 whitespace-nowrap underline ${FOCUS_RING}`}
            >
              zobacz rzecz
            </Link>
          </>
        )}
      </span>
    );
  } else {
    const count = conversation.participant_count;
    title = `${groupName} · ${CHAT_LABEL[kind]}`;
    subtitle =
      (reason !== null && HEADER_LINE[reason]) ||
      (count !== null && `${count} ${pluralPl(count, "uczestnik", "uczestników", "uczestników")}`);
  }

  const showMenu = oneToOne && reason !== "BLOCKED" && reason !== "CHAT_BANNED";
  return (
    <header className="flex flex-none items-center gap-2.5 border-b border-line px-3 py-2.5">
      <Avatar name={oneToOne && counterpart ? counterpart : groupName} size="md" />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[14.5px] leading-tight font-bold">{title}</h1>
        {subtitle && <p className="truncate text-[11.5px] text-ink-soft">{subtitle}</p>}
      </div>
      {showMenu && (
        <ThreadActionsMenu conversationId={conversation.id} name={counterpart} canBlock={reason !== "BLOCKED_BY_ME"} />
      )}
    </header>
  );
}

function MessageList({ thread, showSender }: { thread: Thread; showSender: boolean }) {
  const { items, hasOlder, loadOlder, loadingOlder } = thread;
  const [olderError, setOlderError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const previous = useRef<{ first?: string; last?: string; height: number }>({ height: 0 });

  // New messages at the end follow the bottom when the reader was there (or
  // sent them); older ones prepended above keep the visible message in place.
  // The list sets `overflow-anchor: none`, so this is the only compensation
  // (browser scroll anchoring would add the same delta a second time).
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const prev = previous.current;
    const first = items[0]?.id;
    const last = items.at(-1);
    if (last?.id !== prev.last) {
      if (prev.last === undefined || atBottom.current || last?.is_mine) el.scrollTop = el.scrollHeight;
    } else if (first !== prev.first && prev.first !== undefined) {
      el.scrollTop += el.scrollHeight - prev.height;
    }
    previous.current = { first, last: last?.id, height: el.scrollHeight };
  }, [items]);

  const showOlder = useCallback(async () => {
    setOlderError(null);
    try {
      await loadOlder();
    } catch (err) {
      setOlderError(err instanceof Error ? err.message : "Nie udało się wczytać wiadomości");
    }
  }, [loadOlder]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_TO_BOTTOM_PX;
    if (el.scrollTop === 0 && hasOlder && !loadingOlder && olderError === null) void showOlder();
  };

  return (
    <div
      ref={listRef}
      onScroll={onScroll}
      role="log"
      aria-label="Wiadomości"
      tabIndex={0}
      className={`relative flex flex-1 flex-col gap-1.5 overflow-y-auto bg-cream px-3 pt-3 pb-1.5 [overflow-anchor:none] ${FOCUS_RING}`}
    >
      {hasOlder && (
        <button
          type="button"
          onClick={() => void showOlder()}
          disabled={loadingOlder}
          className={`self-center rounded-full border-[1.5px] border-line bg-paper px-3.5 py-1.5 text-xs font-extrabold text-ink disabled:opacity-60 ${FOCUS_RING}`}
        >
          Wcześniejsze wiadomości
        </button>
      )}
      {olderError && (
        <p role="alert" className="self-center text-xs font-semibold text-danger">
          {olderError}
        </p>
      )}
      {items.map((m, i) => (
        <Fragment key={m.id}>
          {(i === 0 || localDayKey(items[i - 1].created_at) !== localDayKey(m.created_at)) && (
            <DaySeparator message={m} />
          )}
          <MessageBubble
            body={m.body}
            createdAt={m.created_at}
            mine={m.is_mine}
            senderName={m.sender_name}
            showSender={showSender}
            senderIsOrganizer={m.sender_is_organizer}
          />
        </Fragment>
      ))}
    </div>
  );
}

function DaySeparator({ message }: { message: MessageResponse }) {
  return (
    <p className="my-1.5 self-center rounded-full border border-line bg-paper px-2.5 py-0.5 text-[11px] font-bold text-ink-soft">
      {formatDaySeparator(message.created_at)}
    </p>
  );
}

function ThreadLoading() {
  return (
    <>
      <div className="flex flex-none items-center gap-2.5 border-b border-line px-3 py-2.5">
        <span className="h-9 w-9 rounded-full bg-stage" />
        <span className="h-10 w-10 rounded-xl bg-stage" />
        <span className="h-4 w-40 rounded-[10px] bg-stage" />
      </div>
      <div role="status" className="flex flex-1 flex-col gap-2 bg-cream p-3">
        <span className="sr-only">Wczytywanie rozmowy…</span>
        <span className="h-10 w-2/3 rounded-[18px] bg-stage" />
        <span className="h-10 w-1/2 self-end rounded-[18px] bg-stage" />
      </div>
    </>
  );
}

function ThreadUnavailable({ message }: { message: string }) {
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-cream p-4 text-center">
        <p className="text-sm font-semibold">{message}</p>
        <Link
          to={INBOX_PATH}
          className={`rounded-full border-[1.5px] border-line bg-paper px-4 py-2 text-[13px] font-extrabold ${FOCUS_RING}`}
        >
          Wróć do wiadomości
        </Link>
      </div>
    </>
  );
}

function ThreadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-cream p-4 text-center">
        <p role="alert" className="text-sm font-semibold text-danger">
          {message}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className={`rounded-full bg-primary px-4 py-2 text-[13px] font-extrabold text-on-primary ${FOCUS_RING}`}
        >
          Spróbuj ponownie
        </button>
      </div>
    </>
  );
}
