import { useState } from "react";
import type { BlockedPartyResponse } from "../../api/conversations";
import { Avatar } from "../../components/shared/Avatar";
import { useChatBlocks, useChatSafety } from "../../hooks/useChatSafety";
import { AccountSubPageHeader } from "../account/AccountSubPageHeader";
import { ACCOUNT_GHOST_BUTTON } from "../account/accountPageStyles";
import { parseAuditTime } from "./messageTime";

/** „Zablokowane osoby” (`/messages/blocked`, a panel view): the people the
 * caller blocked in chat, newest first, each with „Odblokuj”. */
export function BlockedPeoplePage() {
  const { data, loading, error } = useChatBlocks();

  return (
    <>
      <AccountSubPageHeader
        title="Zablokowane osoby"
        intro="Te osoby nie mogą do Ciebie pisać ani zaczynać rozmów."
      />
      {loading ? (
        <p role="status" className="text-[13px] text-ink-soft">
          Wczytywanie…
        </p>
      ) : error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      ) : data.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-[15px] text-[12.5px] text-ink-soft">
          Nikogo nie blokujesz.
        </p>
      ) : (
        <ul aria-label="Zablokowane osoby" className="overflow-hidden rounded-[22px] border border-line bg-paper">
          {data.map((blocked) => (
            <BlockedRow key={blocked.party_id} blocked={blocked} />
          ))}
        </ul>
      )}
    </>
  );
}

function BlockedRow({ blocked }: { blocked: BlockedPartyResponse }) {
  const { unblockParty } = useChatSafety();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function unblock() {
    setBusy(true);
    setError(null);
    try {
      await unblockParty(blocked.party_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się odblokować — spróbuj ponownie");
      setBusy(false);
    }
  }

  return (
    <li className="border-t border-line py-3 pr-3 pl-3.5 first:border-t-0">
      <div className="flex items-center gap-3">
        <Avatar name={blocked.name} size="md" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-base font-extrabold text-ink">{blocked.name}</span>{" "}
          <span className="text-[13px] text-ink-soft">od {parseAuditTime(blocked.created_at).format("D MMMM")}</span>
        </span>
        <button type="button" onClick={() => void unblock()} disabled={busy} className={ACCOUNT_GHOST_BUTTON}>
          Odblokuj{" "}
          <span className="sr-only">{blocked.name}</span>
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
