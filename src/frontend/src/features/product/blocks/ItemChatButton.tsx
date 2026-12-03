"use client";

import { ChatIcon } from "../../../components/shared/appIcons";
import { AuthSheet } from "../../auth/AuthSheet";
import { useAccountGate } from "../../auth/useAccountGate";
import { useItemPage } from "../ItemPageContext";
import { ITEM_ACCOUNT_MESSAGE } from "../itemPageShared";

/** „Napisz do właściciela” (the ITEM chat), dark so it stands out under the
 * pickup card, for anyone but the owner; an anonymous visitor
 * gets the login sheet first. */
export function ItemChatButton() {
  const { item, view, isLoggedIn, chat } = useItemPage();
  const accountGate = useAccountGate(isLoggedIn);
  if (view.kind === "loading" || view.kind === "hidden" || view.kind === "error" || view.kind === "own") return null;
  return (
    <>
      <button
        type="button"
        disabled={chat.busy}
        onClick={accountGate.guard(() => chat.open({ kind: "ITEM", id: item.id }))}
        className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-[15px] font-extrabold text-white no-underline transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60`}
      >
        <ChatIcon c="currentColor" />
        Napisz do właściciela
      </button>
      {chat.error && (
        <p role="alert" className="mt-1.5 text-xs font-semibold text-danger">
          {chat.error}
        </p>
      )}
      {accountGate.isOpen && <AuthSheet message={ITEM_ACCOUNT_MESSAGE} onClose={accountGate.close} />}
    </>
  );
}
