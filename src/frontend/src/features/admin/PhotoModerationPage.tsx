import { useState } from "react";
import { PAGE_SIZE } from "../../api/pagination";
import type { ModerationStatus } from "../../api/products";
import { PhotoModerationCard } from "./moderation/PhotoModerationCard";
import { AdminFilterChips } from "./AdminFilterChips";
import { AdminPageHeader } from "./AdminPageHeader";
import { EmptyState } from "../../components/shared/EmptyState";
import { Pagination } from "../../components/shared/Pagination";
import { useModerationPhotos } from "../../hooks/useModerationPhotos";

const STATUS_FILTERS: { key: ModerationStatus | "ALL"; label: string }[] = [
  { key: "ALL", label: "Wszystkie" },
  { key: "NEEDS_REVIEW", label: "Do sprawdzenia" },
  { key: "PENDING", label: "Oczekujące" },
  { key: "APPROVED", label: "Zatwierdzone" },
  { key: "REJECTED", label: "Odrzucone" },
];

/** ADMIN-only: every photo users upload, newest first, filterable by
 * moderation status, as a grid of cards with Zatwierdź/Odrzuć to change any
 * photo's status and a bin to remove it from the database and storage. */
export function PhotoModerationPage() {
  const [status, setStatus] = useState<ModerationStatus | null>(null);
  const [page, setPage] = useState(1);
  const { data, total, loading, error, decide, remove } = useModerationPhotos(status, page);

  return (
    <div className="flex flex-col gap-5">
      <AdminPageHeader title="Zdjęcia" subtitle="Wszystkie wgrane zdjęcia, od najnowszych" />
      <AdminFilterChips
        label="Status zdjęć"
        options={STATUS_FILTERS}
        value={status ?? "ALL"}
        onChange={(key) => {
          setStatus(key === "ALL" ? null : key);
          setPage(1);
        }}
      />
      {error ? (
        <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
          Nie udało się wczytać zdjęć: {error}
        </p>
      ) : loading ? (
        <p className="text-sm text-ink-soft">Ładowanie zdjęć…</p>
      ) : data.length === 0 ? (
        <EmptyState title="Brak zdjęć" />
      ) : (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
          {data.map((entry) => (
            <PhotoModerationCard
              key={entry.subject_id}
              entry={entry}
              onDecide={(outcome) =>
                decide({ subject_type: entry.subject_type, subject_id: entry.subject_id, outcome })
              }
              onDelete={() => remove(entry.subject_id)}
            />
          ))}
        </ul>
      )}
      <Pagination page={page} size={PAGE_SIZE} total={total} onPageChange={setPage} />
    </div>
  );
}
