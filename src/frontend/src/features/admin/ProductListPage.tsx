import { Pencil, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "../../routing/navigation";
import { PAGE_SIZE } from "../../api/pagination";
import { useProducts } from "../../hooks/useProducts";
import { useCategories } from "../../hooks/useCategories";
import { usePluginContext } from "../../plugins/host/PluginHost";
import { PluginFilterBar } from "../../plugins/slots/PluginFilterBar";
import { ConfirmDialog } from "../../components/shared/ConfirmDialog";
import { EmptyState } from "../../components/shared/EmptyState";
import { AdminPageHeader } from "./AdminPageHeader";
import { Pagination } from "../../components/shared/Pagination";
import { useAuth } from "../../auth/AuthContext";
import dayjs from "../../utils/dayjs";
import { pluralPl } from "../../utils/plural";
import { buildCategoryIndex, formatCategoryPath, isLeaf } from "../../utils/categoryTree";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const FIELD = `min-h-12 rounded-full border-[1.5px] border-line bg-paper text-[15px] text-ink ${FOCUS_RING}`;
const ICON_BUTTON = `flex size-9 flex-none items-center justify-center rounded-full border-[1.5px] bg-paper ${FOCUS_RING}`;
const HEAD_CELL = "px-5 py-3 text-left text-[12px] font-extrabold tracking-[0.06em] text-ink-soft uppercase";

/** A product's photo, or a soft placeholder tile without one. */
function ProductThumb({ url, size }: { url: string | null; size: "sm" | "md" }) {
  const box = size === "sm" ? "size-10" : "size-13";
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- external catalog URL, no Next image config for it
    <img src={url} alt="" className={`${box} flex-none rounded-xl object-cover`} />
  ) : (
    <span aria-hidden="true" className={`${box} flex-none rounded-xl bg-[linear-gradient(150deg,#e3f2ea,#9fd0b4)]`} />
  );
}

/** The last two levels of a category path, with „…” for the rest. */
function shortPath(path: string): string {
  const parts = path.split(" › ");
  return parts.length > 2 ? `… › ${parts.slice(-2).join(" › ")}` : path;
}

/** `/admin/products`: the catalog — search, a category filter and plugin
 * filters, then a table in a card (cards on a phone) with Edytuj and a bin
 * per product (confirmed before deleting), paged. */
export function ProductListPage() {
  const { permissions } = useAuth();
  const canEdit = permissions.includes("EDIT");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string | undefined>(undefined);
  const [sortField, setSortField] = useState<string | undefined>(undefined);
  const [pluginFilters, setPluginFilters] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);
  const { getProductListFilters } = usePluginContext();
  const { data: categories } = useCategories();
  const categoryIndex = useMemo(() => buildCategoryIndex(categories), [categories]);
  // Products only sit on leaves and the backend filter has no descendant match.
  const leafOptions = useMemo(
    () =>
      categories
        .filter((c) => isLeaf(categoryIndex, c.id))
        .map((c) => ({ id: c.id, path: formatCategoryPath(categoryIndex, c.id) }))
        .sort((a, b) => a.path.localeCompare(b.path, "pl")),
    [categories, categoryIndex],
  );
  const categoryPath = (categoryId: string): string =>
    formatCategoryPath(categoryIndex, categoryId) || `#${categoryId}`;

  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [searchInput]);

  const { data: products, total, loading, error, remove } = useProducts({
    search: search || undefined,
    category_id: categoryFilter,
    sortField,
    pluginFilters: pluginFilters.length > 0 ? pluginFilters : undefined,
    page,
  });

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (deleteId === null) return;
    setDeleting(true);
    try {
      await remove(deleteId);
      setDeleteId(null);
    } catch {
      // Error is handled by hook
    } finally {
      setDeleting(false);
    }
  }

  function handleSort(field: string) {
    setSortField((prev) => (prev === field ? undefined : field));
    setPage(1);
  }

  function handlePluginFilterChange(filters: string[]) {
    setPluginFilters(filters);
    setPage(1);
  }

  if (error) {
    return (
      <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
        Nie udało się wczytać rzeczy: {error}
      </p>
    );
  }

  const sortButton = (field: string, label: string) => (
    <button
      type="button"
      onClick={() => handleSort(field)}
      aria-pressed={sortField === field}
      className={`inline-flex items-center gap-1 uppercase ${FOCUS_RING}`}
    >
      {label}
      <span aria-hidden="true">{sortField === field ? "▲" : ""}</span>
    </button>
  );
  const addLink = canEdit ? (
    <Link
      to="/admin/products/new"
      className={`inline-flex min-h-11.5 items-center rounded-full bg-primary px-5 text-[15px] font-extrabold text-on-primary no-underline shadow-[0_6px_16px_-8px_rgba(27,129,104,0.7)] ${FOCUS_RING}`}
    >
      + Dodaj rzecz
    </Link>
  ) : null;

  return (
    <div className="flex flex-col gap-5">
      <AdminPageHeader title="Rzeczy" subtitle="Katalog rzeczy, z którego korzystają użytkownicy" action={addLink} />

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <label className={`${FIELD} flex flex-1 items-center gap-2 px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring`}>
          <Search size={16} aria-hidden="true" className="flex-none text-ink-soft" />
          <span className="sr-only">Szukaj rzeczy</span>
          <input
            type="search"
            placeholder="Szukaj po nazwie…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-soft"
          />
        </label>
        <select
          aria-label="Filtruj po kategorii"
          value={categoryFilter ?? ""}
          onChange={(e) => {
            setCategoryFilter(e.target.value || undefined);
            setPage(1);
          }}
          className={`${FIELD} px-4 font-bold sm:w-60`}
        >
          <option value="">Wszystkie kategorie</option>
          {leafOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.path}
            </option>
          ))}
        </select>
        <PluginFilterBar filters={getProductListFilters()} onFilterChange={handlePluginFilterChange} />
      </div>

      {loading ? (
        <p className="text-sm text-ink-soft">Ładowanie rzeczy…</p>
      ) : products.length === 0 ? (
        <EmptyState title="Nie ma takich rzeczy" description="Dodaj pierwszą rzecz albo zmień filtry." action={addLink ?? undefined} />
      ) : (
        <>
          <p className="text-[13px] font-bold text-ink-soft md:hidden">
            Pokazano {products.length} z {total}
          </p>
          <ul className="flex flex-col gap-2.5 md:hidden">
            {products.map((product) => (
              <li key={product.id} className="flex items-center gap-3 rounded-[20px] border border-line bg-paper p-3">
                <ProductThumb url={product.photo_url} size="md" />
                <Link to={`/admin/products/${product.id}`} className={`min-w-0 flex-1 rounded-lg text-ink no-underline ${FOCUS_RING}`}>
                  <span className="block truncate text-[15px] font-extrabold">{product.name}</span>
                  <span className="block truncate text-[12.5px] text-ink-soft">
                    {categoryPath(product.category_id).split(" › ").at(-1)} · {dayjs(product.created_at).format("D MMM YYYY")}
                  </span>
                </Link>
                {canEdit && (
                  <>
                    <Link
                      to={`/admin/products/${product.id}/edit`}
                      aria-label={`Edytuj: ${product.name}`}
                      className={`${ICON_BUTTON} size-10 border-line text-ink`}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDeleteId(product.id)}
                      aria-label={`Usuń: ${product.name}`}
                      className={`${ICON_BUTTON} size-10 border-danger-soft text-danger`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>

          <div className="hidden overflow-hidden rounded-3xl border border-line bg-paper md:block">
            <table className="w-full table-fixed border-collapse">
              <thead className="bg-[#f6f1e8]">
                <tr>
                  <th scope="col" className={HEAD_CELL}>
                    {sortButton("name", "Rzecz")}
                  </th>
                  <th scope="col" className={HEAD_CELL}>
                    Kategoria
                  </th>
                  <th scope="col" className={`${HEAD_CELL} w-32`}>
                    {sortButton("createdAt", "Dodano")}
                  </th>
                  {canEdit && (
                    <th scope="col" className={`${HEAD_CELL} w-40 text-right`}>
                      Akcje
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {products.map((product) => {
                  const path = categoryPath(product.category_id);
                  return (
                    <tr key={product.id} className="border-t border-line hover:bg-[#fbf8f3]">
                      <td className="px-5 py-2.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <ProductThumb url={product.photo_url} size="sm" />
                          <span className="min-w-0">
                            <Link
                              to={`/admin/products/${product.id}`}
                              aria-label={product.name}
                              className={`block truncate rounded text-[15px] font-extrabold text-ink no-underline ${FOCUS_RING}`}
                            >
                              {product.name}
                            </Link>
                            {product.description ? (
                              <span className="block truncate text-[12.5px] text-ink-soft">{product.description}</span>
                            ) : (
                              <span className="block text-[12.5px] text-[#8a9a92] italic">Bez opisu</span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-2.5">
                        <span title={path} className="block truncate text-[13.5px] text-ink-soft">
                          {shortPath(path)}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-[13.5px] whitespace-nowrap text-ink-soft">
                        {dayjs(product.created_at).format("D MMM YYYY")}
                      </td>
                      {canEdit && (
                        <td className="px-5 py-2.5">
                          <div className="flex justify-end gap-1.5">
                            <Link
                              to={`/admin/products/${product.id}/edit`}
                              aria-label={`Edytuj: ${product.name}`}
                              className={`inline-flex min-h-9 items-center rounded-full border-[1.5px] border-line bg-paper px-3.5 text-[13.5px] font-extrabold text-ink no-underline hover:border-line-strong ${FOCUS_RING}`}
                            >
                              Edytuj
                            </Link>
                            <button
                              type="button"
                              onClick={() => setDeleteId(product.id)}
                              aria-label={`Usuń: ${product.name}`}
                              className={`${ICON_BUTTON} border-danger-soft text-danger hover:bg-danger-soft`}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="border-t border-line px-5 py-3 text-[13.5px] text-ink-soft">
              {products.length} z {total} {pluralPl(total, "rzecz", "rzeczy", "rzeczy")}
            </p>
          </div>
        </>
      )}
      <Pagination page={page} size={PAGE_SIZE} total={total} onPageChange={setPage} />

      <ConfirmDialog
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title="Usunąć rzecz?"
        message="Rzecz zniknie z katalogu. Tego nie da się cofnąć."
        loading={deleting}
      />
    </div>
  );
}
