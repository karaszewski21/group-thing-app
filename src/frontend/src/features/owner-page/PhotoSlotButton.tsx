import { Camera } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { MediaKind, OwnerMedia } from "../../api/media";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { ACCEPTED_PHOTO_TYPES, photoFileError } from "../product/itemPageShared";
import { SafeImage } from "../product/ItemGallery";
import { CoverFrameEditor } from "./CoverFrameEditor";
import { useOwnerPageEditing } from "./ownerPageEditing";

type SlotKind = Exclude<MediaKind, "GALLERY">;

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const SHEET_BUTTON = `flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-4 text-left text-[15px] font-extrabold ${FOCUS_RING}`;

interface SlotCopy {
  title: string;
  change: string;
  add: string;
  remove: string;
  hint: string;
  added: string;
  removed: string;
}

const COPY: Record<SlotKind, SlotCopy> = {
  COVER: {
    title: "Baner",
    change: "Zmień baner",
    add: "Dodaj baner",
    remove: "Usuń baner",
    hint: "Szeroki obraz u góry strony. Bez banera widać kolory strony. Nowy zobaczą inni po sprawdzeniu.",
    added: "Baner dodany — inni zobaczą go po sprawdzeniu",
    removed: "Usunięto baner",
  },
  LOGO: {
    title: "Logo",
    change: "Zmień logo",
    add: "Dodaj logo",
    remove: "Usuń logo",
    hint: "Kwadratowe zdjęcie przy nazwie. Bez niego widać inicjały. Nowe zobaczą inni po sprawdzeniu.",
    added: "Logo dodane — inni zobaczą je po sprawdzeniu",
    removed: "Usunięto logo",
  },
  AVATAR: {
    title: "Awatar",
    change: "Zmień awatar",
    add: "Dodaj awatar",
    remove: "Usuń awatar",
    hint: "Kwadratowe zdjęcie przy imieniu. Bez niego widać inicjały. Nowe zobaczą inni po sprawdzeniu.",
    added: "Awatar dodany — inni zobaczą go po sprawdzeniu",
    removed: "Usunięto awatar",
  },
};

function isAwaiting(media: OwnerMedia): boolean {
  return media.status === "PENDING" || media.status === "NEEDS_REVIEW";
}

/** The slot's live photo, the one awaiting moderation and the rejected ones. */
function slotRows(media: OwnerMedia[], kind: SlotKind) {
  const rows = media.filter((m) => m.kind === kind);
  return {
    approved: rows.find((m) => m.status === "APPROVED") ?? null,
    pending: rows.find(isAwaiting) ?? null,
    rejected: rows.filter((m) => m.status === "REJECTED"),
  };
}

/** A button-like label over a hidden file input. */
export function PhotoPick({
  label,
  disabled,
  className,
  children,
  onFile,
}: {
  label: string;
  disabled: boolean;
  className: string;
  children: ReactNode;
  onFile: (file: File) => void;
}) {
  return (
    <label
      className={`cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring ${
        disabled ? "pointer-events-none opacity-60" : ""
      } ${className}`}
    >
      {children}
      <input
        type="file"
        accept={ACCEPTED_PHOTO_TYPES}
        aria-label={label}
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
        className="sr-only"
      />
    </label>
  );
}

interface PhotoSlotButtonProps {
  kind: SlotKind;
  /** `pill`: a small "Zmień baner" with a camera over the banner; `badge`: a
   * small round camera in the page's color on the logo or avatar. Both keep a
   * 44 px hit area. */
  look: "pill" | "badge";
  className?: string;
}

/** The owner's camera on the banner, logo or avatar; it opens the slot's sheet.
 * Nothing for a visitor. */
export function PhotoSlotButton({ kind, look, className = "" }: PhotoSlotButtonProps) {
  const editing = useOwnerPageEditing();
  const [open, setOpen] = useState(false);
  if (!editing) return null;
  const copy = COPY[kind];
  const { approved, pending } = slotRows(editing.media, kind);
  const label = approved || pending ? copy.change : copy.add;

  return (
    <>
      {look === "pill" ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={`z-[2] flex min-h-8 items-center gap-1 rounded-full bg-paper/95 px-2.5 text-[12px] font-extrabold text-ink shadow-md after:absolute after:-inset-1.5 after:content-[''] hover:bg-paper lg:min-h-9 lg:px-3 lg:text-[13px] ${FOCUS_RING} ${className}`}
        >
          <Camera aria-hidden="true" className="h-3.5 w-3.5 text-primary-fg" strokeWidth={2.2} />
          {label}
          {pending && (
            <>
              {/* On a phone a dot, so the pill fits beside "Zmień design" on the banner. */}
              <span aria-hidden="true" className="size-2 rounded-full bg-accent sm:hidden" />
              <span className="sr-only text-[11px] font-extrabold text-accent-fg sm:not-sr-only"> · w weryfikacji</span>
            </>
          )}
        </button>
      ) : (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={label}
          onClick={() => setOpen(true)}
          className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-paper bg-primary text-on-primary shadow-md after:absolute after:-inset-1.5 after:content-[''] ${FOCUS_RING} ${className}`}
        >
          <Camera aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
      )}
      {open && <PhotoSlotSheet kind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Change or remove one photo slot; every action saves at once. The banner
 * can also be framed, and a new one goes straight to its frame. */
function PhotoSlotSheet({ kind, onClose }: { kind: SlotKind; onClose: () => void }) {
  const editing = useOwnerPageEditing();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [framing, setFraming] = useState(false);
  if (!editing) return null;
  const { media, coverShapes, actions, initials, notify } = editing;
  const copy = COPY[kind];
  const { approved, pending, rejected } = slotRows(media, kind);
  const shown = pending ?? approved;
  const cover = kind === "COVER";

  async function run(action: () => Promise<void>, done: string, after: () => void = onClose) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
      return;
    }
    notify(done);
    setBusy(false);
    after();
  }

  function upload(file: File) {
    const invalid = photoFileError(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    void run(() => actions.upload(kind, file), copy.added, cover ? () => setFraming(true) : onClose);
  }

  const previewClass = cover ? "block h-28 w-full rounded-2xl" : "mx-auto block size-24 rounded-full";

  const errorMessage = error && (
    <p role="alert" className="text-[13px] font-semibold text-danger">
      {error}
    </p>
  );

  if (framing && shown) {
    return (
      <ModalSheet title="Ustaw kadr" onClose={() => (busy ? undefined : onClose())}>
        <CoverFrameEditor
          key={shown.id}
          imageUrl={shown.url}
          frame={shown.frame}
          shapes={coverShapes}
          busy={busy}
          onCancel={onClose}
          onSave={(frame) =>
            void run(
              () => actions.setFrame(shown.id, frame),
              pending ? "Zapisano kadr — zobaczysz go na stronie po sprawdzeniu banera" : "Zapisano kadr",
            )
          }
        />
        {errorMessage}
      </ModalSheet>
    );
  }

  return (
    <ModalSheet title={copy.title} onClose={() => (busy ? undefined : onClose())}>
      <div aria-busy={busy} className="flex flex-col gap-3 font-sans">
        {shown ? (
          <SafeImage src={shown.thumb_url} alt="" className={previewClass} placeholderSize={28} />
        ) : (
          <span
            aria-hidden="true"
            className={`${previewClass} flex items-center justify-center bg-primary font-serif text-3xl font-bold text-on-primary`}
          >
            {cover ? null : initials}
          </span>
        )}
        {pending && (
          <p className="rounded-2xl bg-accent-soft px-3 py-2 text-[13px] font-bold text-ink">
            {approved ? "Nowe zdjęcie czeka na sprawdzenie — zastąpi obecne." : "Czeka na sprawdzenie — inni zobaczą je potem."}
          </p>
        )}
        {!pending && rejected.length > 0 && (
          <p className="rounded-2xl bg-danger-soft px-3 py-2 text-[13px] font-bold text-danger">
            Ostatnie zdjęcie odrzuciła moderacja — dodaj inne.
          </p>
        )}
        <p className="text-[13px] leading-snug text-ink-soft">{copy.hint}</p>
        <PhotoPick
          label={approved || pending ? copy.change : copy.add}
          disabled={busy}
          onFile={upload}
          className={`${SHEET_BUTTON} bg-cream text-ink`}
        >
          <span aria-hidden="true">🖼️</span>
          {busy ? "Wysyłanie…" : approved || pending ? copy.change : copy.add}
        </PhotoPick>
        {cover && shown && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              setFraming(true);
            }}
            className={`${SHEET_BUTTON} bg-cream text-ink`}
          >
            <span aria-hidden="true">✂️</span>
            Ustaw kadr
          </button>
        )}
        {pending && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => actions.remove(pending.id), "Anulowano nowe zdjęcie")}
            className={`${SHEET_BUTTON} bg-paper text-ink ring-1 ring-line`}
          >
            Anuluj nowe zdjęcie
          </button>
        )}
        {approved && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => actions.remove(approved.id), copy.removed)}
            className={`${SHEET_BUTTON} bg-danger-soft text-danger`}
          >
            {copy.remove}
          </button>
        )}
        {rejected.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                for (const m of rejected) await actions.remove(m.id);
              }, "Usunięto odrzucone zdjęcia")
            }
            className={`${SHEET_BUTTON} bg-paper text-ink-soft ring-1 ring-line`}
          >
            Usuń odrzucone zdjęcia
          </button>
        )}
        {errorMessage}
      </div>
    </ModalSheet>
  );
}
