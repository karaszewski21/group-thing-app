import { SectionHeading } from "../../../components/shared/SectionHeading";
import { useState } from "react";
import { PhotoViewer } from "../../../components/shared/PhotoViewer";
import { OwnerGallery } from "../../owner-page/OwnerGallery";
import { useOwnerPageEditing } from "../../owner-page/ownerPageEditing";
import { SafeImage } from "../../product/ItemGallery";
import type { BlockProps, OrganizerPageData } from "../layouts/types";

const COLUMNS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2" };

// eslint-disable-next-line react-refresh/only-export-components -- the renderer reads each block's isEmpty next to it
export function isGalleryEmpty(data: OrganizerPageData): boolean {
  return (data.organization.gallery ?? []).length === 0;
}

/** The organization's approved photos: up to three square thumbnails in a
 * row, or one full-width 4:3 photo. Tapping a tile opens the fullscreen
 * viewer at that photo. `on-primary` is for the primary-colored LINKS page.
 * The owner gets their own gallery with ＋ and the bins instead. */
export function GalleryBlock({ data, variant }: BlockProps) {
  const owner = useOwnerPageEditing() !== null;
  if (owner) return <OwnerGallery onPrimary={variant === "on-primary"} />;
  return <PublicGallery data={data} variant={variant} />;
}

function PublicGallery({ data, variant }: Pick<BlockProps, "data" | "variant">) {
  const { name, gallery = [] } = data.organization;
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const single = gallery.length === 1;

  return (
    <section aria-label="Galeria" className="px-6 pt-6">
      <SectionHeading onPrimary={variant === "on-primary"} className={variant === "on-primary" ? "justify-center" : ""}>
        Galeria
      </SectionHeading>
      <ul className={`grid gap-2 ${COLUMNS[gallery.length] ?? "grid-cols-3"}`}>
        {gallery.map((photo, index) => (
          <li key={photo.url}>
            <button
              type="button"
              onClick={() => setViewerIndex(index)}
              aria-label={`Powiększ zdjęcie ${index + 1} z ${gallery.length}`}
              className="block w-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              <SafeImage
                src={single ? photo.url : photo.thumb_url}
                alt={`${name} — zdjęcie ${index + 1} z ${gallery.length}`}
                className={`w-full rounded-2xl ${single ? "aspect-[4/3]" : "aspect-square"}`}
                placeholderSize={single ? 48 : 28}
              />
            </button>
          </li>
        ))}
      </ul>
      {viewerIndex !== null && (
        <PhotoViewer
          name={name}
          urls={gallery.map((photo) => photo.url)}
          startIndex={viewerIndex}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </section>
  );
}
