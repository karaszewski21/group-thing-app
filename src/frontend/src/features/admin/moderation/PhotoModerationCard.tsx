import { Trash2 } from "lucide-react";
import { useState } from "react";
import type { ModerationQueueEntry, ModerationSubjectType } from "../../../api/moderation";
import type { ModerationStatus } from "../../../api/products";
import dayjs from "../../../utils/dayjs";
import { ConfirmDialog } from "../../../components/shared/ConfirmDialog";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const STATUS_CHIPS: Record<ModerationStatus, { label: string; tone: string }> = {
  APPROVED: { label: "Zatwierdzone", tone: "bg-primary-soft text-primary-fg" },
  NEEDS_REVIEW: { label: "Do sprawdzenia", tone: "bg-[#ffe3cf] text-[#8a3704]" },
  PENDING: { label: "Oczekuje", tone: "bg-[#ece5da] text-ink-soft" },
  REJECTED: { label: "Odrzucone", tone: "bg-danger-soft text-danger" },
};

const MEDIA_KIND_LABELS: Record<NonNullable<ModerationQueueEntry["media_kind"]>, string> = {
  LOGO: "Logo",
  AVATAR: "Awatar",
  COVER: "Baner",
  GALLERY: "Galeria",
};

const TITLES: Record<ModerationSubjectType, (entry: ModerationQueueEntry) => string> = {
  PHOTO: (entry) => entry.product_name,
  MEDIA: (entry) => (entry.media_kind ? `${MEDIA_KIND_LABELS[entry.media_kind]} · ${entry.product_name}` : entry.product_name),
};

const KIND_LABELS: Record<ModerationSubjectType, string> = {
  PHOTO: "Rzecz",
  MEDIA: "Strona",
};

function formatScores(scores: Record<string, number> | null): string {
  if (!scores) return "Bez oceny modelu";
  return Object.entries(scores)
    .sort(([, a], [, b]) => b - a)
    .map(([label, score]) => `${label} ${score.toFixed(2)}`)
    .join(" · ");
}

/** One uploaded photo as a grid card: the photo with its status chip, what it
 * shows, when, the model scores and the admin's actions — Zatwierdź/Odrzuć
 * (each offered only when it changes the status) and a confirmed,
 * irreversible delete. */
export function PhotoModerationCard({
  entry,
  onDecide,
  onDelete,
}: {
  entry: ModerationQueueEntry;
  onDecide: (outcome: "APPROVED" | "REJECTED") => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = TITLES[entry.subject_type](entry);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function confirmDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : String(err));
      setDeleting(false);
    }
  }

  async function decide(outcome: "APPROVED" | "REJECTED") {
    setBusy(true);
    setError(null);
    try {
      await onDecide(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  const chip = STATUS_CHIPS[entry.status];
  return (
    <li className="flex flex-col overflow-hidden rounded-[20px] border border-line bg-paper">
      <div className="relative aspect-square bg-[#f6f1e8]">
        {entry.photo_url && (
          // eslint-disable-next-line @next/next/no-img-element -- storage URL of a photo under review
          <img src={entry.photo_url} alt={`Zdjęcie: ${title}`} className="absolute inset-0 size-full object-cover" />
        )}
        <span className={`absolute top-2 left-2 rounded-full px-2.5 py-1 text-[11.5px] font-extrabold ${chip.tone}`}>{chip.label}</span>
      </div>
      <div className="flex flex-col gap-0.5 px-3 pt-2.5 pb-1">
        <p className="truncate text-sm font-extrabold text-ink">{title}</p>
        <p className="text-xs text-ink-soft">
          {KIND_LABELS[entry.subject_type]} · {dayjs(entry.submitted_at).format("DD.MM.YYYY HH:mm")}
        </p>
        <p className="truncate text-xs font-bold text-ink-soft" title={entry.model_id ?? undefined}>
          {formatScores(entry.scores)}
        </p>
        {error && (
          <p role="alert" className="text-[12.5px] font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="mt-auto flex gap-1.5 px-3 pt-2 pb-3">
        {entry.status !== "APPROVED" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void decide("APPROVED")}
            className={`min-h-9 flex-1 rounded-full bg-primary text-[13px] font-extrabold text-on-primary disabled:opacity-60 ${FOCUS_RING}`}
          >
            Zatwierdź
          </button>
        )}
        {entry.status !== "REJECTED" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void decide("REJECTED")}
            className={`min-h-9 flex-1 rounded-full border-[1.5px] border-line bg-paper text-[13px] font-extrabold text-ink hover:border-line-strong disabled:opacity-60 ${FOCUS_RING}`}
          >
            Odrzuć
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmingDelete(true)}
          aria-label={`Usuń zdjęcie: ${title}`}
          className={`flex size-9 flex-none items-center justify-center rounded-full border-[1.5px] border-danger-soft bg-paper text-danger hover:bg-danger-soft disabled:opacity-60 ${FOCUS_RING}`}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
      <ConfirmDialog
        open={confirmingDelete}
        onClose={() => {
          setConfirmingDelete(false);
          setDeleteError(null);
        }}
        onConfirm={() => void confirmDelete()}
        title="Usunąć zdjęcie?"
        message={`Zdjęcie „${title}” zniknie z bazy i z magazynu plików. Tego nie da się cofnąć.`}
        loading={deleting}
        error={deleteError}
      />
    </li>
  );
}
