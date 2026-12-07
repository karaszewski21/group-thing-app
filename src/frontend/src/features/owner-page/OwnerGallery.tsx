import { SectionHeading } from "../../components/shared/SectionHeading";
import { useState } from "react";
import type { OwnerMedia } from "../../api/media";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { TrashIcon } from "../../components/shared/appIcons";
import { ModerationBadge, type ModerationLabels } from "../../components/shared/PhotoGalleryField";
import { photoFileError } from "../product/itemPageShared";
import { SafeImage } from "../product/ItemGallery";
import { useOwnerPageEditing } from "./ownerPageEditing";
import { PhotoPick } from "./PhotoSlotButton";

const MAX_GALLERY = 3;

const LABELS: ModerationLabels = { PENDING: "W weryfikacji", NEEDS_REVIEW: "W weryfikacji", REJECTED: "Odrzucone" };

/** The owner's gallery in place of the public one: every photo with its
 * moderation badge and a bin, and "＋ Dodaj zdjęcie" while there is room.
 * `onPrimary` is for the primary-colored LINKS page. Renders nothing for a
 * visitor. */
export function OwnerGallery({ onPrimary = false, className = "px-4 pt-6" }: { onPrimary?: boolean; className?: string }) {
  const editing = useOwnerPageEditing();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ photo: OwnerMedia; n: number } | null>(null);
  if (!editing) return null;
  const { media, actions, notify } = editing;
  const rows = media.filter((m) => m.kind === "GALLERY");
  const ordered = rows.filter((m) => m.status !== "REJECTED");
  const photos = [...ordered, ...rows.filter((m) => m.status === "REJECTED")];
  const soft = onPrimary ? "text-on-primary" : "text-ink-soft";

  async function upload(file: File) {
    const invalid = photoFileError(file);
    setError(invalid);
    if (invalid) return;
    setUploading(true);
    try {
      await actions.upload("GALLERY", file);
      notify("Zdjęcie dodane — inni zobaczą je po sprawdzeniu");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <section aria-labelledby="owner-gallery" aria-busy={uploading} className={className}>
      <div
        className={`rounded-[20px] p-2.5 outline-2 outline-dashed ${onPrimary ? "outline-on-primary/60" : "outline-primary/40"}`}
      >
      <SectionHeading
        id="owner-gallery"
        onPrimary={onPrimary}
        className="mb-2"
        aside={
          <span className={`shrink-0 text-[13px] font-extrabold ${soft}`}>
            {ordered.length}/{MAX_GALLERY}
          </span>
        }
      >
        Galeria
      </SectionHeading>
      <ul className="grid grid-cols-3 gap-2">
        {photos.map((photo, index) => {
          const n = index + 1;
          return (
            <li key={photo.id} className="relative">
              <SafeImage
                src={photo.thumb_url}
                alt={`Zdjęcie ${n}`}
                className={`aspect-square w-full rounded-2xl object-cover ${onPrimary ? "border-2 border-on-primary/70" : ""} ${photo.status === "REJECTED" ? "opacity-60" : ""}`}
                placeholderSize={24}
              />
              {photo.status !== "APPROVED" && (
                <span className="absolute top-1.5 left-1.5">
                  <ModerationBadge status={photo.status} labels={LABELS} />
                </span>
              )}
              <button
                type="button"
                aria-label={`Usuń zdjęcie ${n}`}
                onClick={() => setRemoving({ photo, n })}
                className="absolute right-1.5 bottom-1.5 flex h-10 w-10 items-center justify-center rounded-full bg-paper/90 text-danger shadow-md hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <TrashIcon />
              </button>
            </li>
          );
        })}
        {uploading && (
          <li aria-hidden="true" className="aspect-square rounded-2xl bg-line motion-safe:animate-pulse" />
        )}
        {!uploading && ordered.length < MAX_GALLERY && (
          <li>
            <PhotoPick
              label="Dodaj zdjęcie do galerii"
              disabled={false}
              onFile={(file) => void upload(file)}
              className={`flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-2xl border-[1.5px] border-dashed text-[13px] font-extrabold ${
                onPrimary ? "border-on-primary/80 bg-on-primary/10 text-on-primary" : "border-line-strong bg-paper text-primary-fg"
              }`}
            >
              <span aria-hidden="true" className="text-2xl leading-none">
                ＋
              </span>
              Dodaj zdjęcie
            </PhotoPick>
          </li>
        )}
      </ul>
      {error && (
        <p role="alert" className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      <p className={`mt-2 text-[12.5px] ${soft}`}>
        {photos.length === 0
          ? `Galeria jest pusta — goście jej nie widzą. Dodaj do ${MAX_GALLERY} zdjęć.`
          : `Do ${MAX_GALLERY} zdjęć. Inni zobaczą nowe po sprawdzeniu.`}
      </p>
      </div>
      {removing && (
        <ConfirmDeleteDialog
          title="Usunąć to zdjęcie z galerii?"
          body={`Zdjęcie ${removing.n} zniknie z Twojej strony.`}
          confirmLabel="Usuń"
          fallbackError="Nie udało się usunąć zdjęcia. Spróbuj ponownie."
          onConfirm={async () => {
            await actions.remove(removing.photo.id);
            setRemoving(null);
            notify("Usunięto zdjęcie");
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}
