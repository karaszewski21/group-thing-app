## Data Fetching & Dates

### TanStack Query for Server State

Fetch server state with TanStack Query v5 (`@tanstack/react-query`, `useQuery`), not `useState` + `useEffect`. Data access lives in hooks in `src/hooks/` (e.g. `useCategories`, `useProducts`, `useTermAccess`) that wrap functions from `src/api/*.ts`. Components use those hooks rather than calling `useQuery` ad hoc on API modules.

### One Shared QueryClient

Get the QueryClient only from `getQueryClient()` in `src/api/queryClient.ts`: one singleton in the browser, and a new client per server render, so no cache is shared between requests. `src/app/providers.tsx` provides it via `QueryClientProvider`; components and hooks reach it with `useQueryClient()`, never with a module-level client. Retry policy: no retry for an `ApiError` with status < 500 (404/403/409 won't change on retry); up to 2 retries for network/5xx failures.

### Server-Side Reads Only Through `api/server.ts`

Code that runs on the server (`generateMetadata`, server pages and layouts in `src/app/`) reads the backend only through `src/api/server.ts` (`import "server-only"`). Its `serverGet<T>(path)` calls `${BACKEND_INTERNAL_URL}/api…` with `cache: "no-store"`, is always anonymous (the `auth_token` cookie and any token are never forwarded), is wrapped in React `cache()` so the metadata, the layout and the page share one fetch per request, and returns `null` on a network error or a non-2xx status, so the page still renders with the default metadata. Add a named loader next to the existing ones (`getPublicOrganizationOnServer`, `getEventOnServer`, `getPublicCircleOnServer`) instead of calling `fetch` in a route file. Server reads are for metadata and the initial palette only; the page's data still comes from the client hooks.

```ts
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return eventMetadata(await getEventOnServer((await params).eventId));
}
```

### Query Keys

Use array keys. The first element is a resource-name constant defined in the hook, followed by the params. Invalidate by that prefix.

```ts
const CATEGORIES_KEY = ["categories"] as const;
useQuery({ queryKey: CATEGORIES_KEY, queryFn: getCategories });
// ["products", { categoryId, search, sortField, pluginFilters }]
// ["groupAccess", groupId, termId ?? null]
```

### Mutations Invalidate the Resource Prefix

Call the `src/api` function, then `await queryClient.invalidateQueries({ queryKey: PREFIX })` so the hook's returned promise resolves only after the refetch. Invalidate the whole resource prefix, not one filtered list, because a write can move items between filtered lists. Backend error messages (`extractProblemMessage`) must reach the caller verbatim (e.g. a 409 shown inline).

```ts
const remove = useCallback(async (id: number) => {
  try { await apiDeleteCategory(id); } catch (err) { throw new Error(extractProblemMessage(err)); }
  await queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });
}, [queryClient]);
```

### App-Shaped Hook Return

Hooks return a stable app shape so components don't depend on React Query types:
- `data` with a module-level empty-array fallback constant (stable reference, e.g. `const NO_CATEGORIES: Category[] = []`)
- `loading = query.isPending`
- `error: string | null`
- `refetch(): Promise<void>`

### Keep Values Out of the Key When Data Must Survive Their Change

Don't put a value in the query key if its change must NOT discard the data currently shown. Example: `useTermAccess` keeps the auth token out of the key. The query result is tagged `{ data, forToken }`, a `useEffect` refetches on token change, and `isStale` is derived (`forToken !== token`). The page keeps showing the old data, and keeps it alongside `refreshError` if the refetch fails. Document the reason in the hook's doc comment.

### Dates with dayjs

New date formatting/manipulation code uses `dayjs` imported from `src/utils/dayjs.ts` (which sets the Polish locale `pl`). Never import directly from `"dayjs"`, and don't hand-roll `Date`/`Intl` logic. The existing `src/utils/format.ts` helpers are legacy (en-US `Intl`) and may be migrated to dayjs when touched.

```ts
import dayjs from "../utils/dayjs";
dayjs(iso).format("D MMMM YYYY");
```

### Pass Mutation Callbacks Down Instead of Re-subscribing
A child component rendered under a host that already uses a TanStack Query hook (e.g. `useMyLocations`) takes the hook's mutation callbacks (`create`, `update`, `remove`) as props instead of calling the hook again. A second subscriber mounting with the default `staleTime: 0` triggers a background refetch every time it mounts (e.g. each time an inline add form opens), which can race with optimistic or pre-check logic. Reference: `components/shared/LocationAddForm.tsx` (`create: (request) => Promise<LocationResponse>` prop), passed from `components/shared/LocationPicker.tsx` and `features/places/PlacesView.tsx`.
```tsx
const { data: locations, create } = useMyLocations();   // host: the only subscriber
<LocationAddForm create={create} onSaved={...} />
```

### Documented staleTime Exception: Categories
The categories list (`useCategories`, a ~2300-node tree) is the one documented exception to the default `staleTime: 0`: it uses a 5-minute `staleTime` (`CATEGORIES_STALE_TIME_MS`). In exchange, every write that changes categories or product counts must `await queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY })`: `useCategories` create/update/remove/move, the `useProducts` invalidate, and the admin `ProductFormPage` after save. A new write path that affects categories or product counts adds the same invalidation.

### Documented staleTime Exception: Meeting Avatar
`useMeetingAvatar` (`src/hooks/useMeetingAvatar.ts`) reads the public system meeting avatar (`GET /api/public/settings/meeting-avatar`, key prefix `MEETING_AVATAR_KEY = "meeting-avatar"`) with a 5-minute `staleTime` (`MEETING_AVATAR_STALE_TIME_MS`), because every scene-less tile on a page reads it. This is allowed only because every write — the admin avatar upload and delete in `hooks/useAppSettings.ts` — awaits invalidation of both the `meeting-avatar` prefix and the settings prefix. A new write path that changes the avatar adds the same invalidation.

### Documented Exception: Imperative Auth-Flow Calls (Google Nonce)
A call whose every invocation changes server-side state for the browser is not server state, so it is not a TanStack query or mutation hook. The Google nonce is a plain `POST` through `src/api/auth.ts::getGoogleNonce` (`null` on 503, other errors rethrown), called imperatively from `features/auth/useGoogleSignIn.ts` (on mount, on the refresh timer and after a failed sign-in): each call rotates the `aj_google_nonce` cookie, so it must never be cached, deduped, retried behind the hook's back or refetched on focus. The API wrapper still lives in `src/api/`, and the state-bound flow (nonce, timer, GIS lifecycle) in its dedicated hook. A new call of this kind needs the same justification recorded here.
```ts
const nonce = await getGoogleNonce();   // in the hook's flow, never inside useQuery/useMutation
```

### Documented Exception: Fire-and-Forget Analytics Beacon
A page view is a write the page never reads back, so it is neither a query nor a mutation hook. `src/api/analytics.ts::sendPageView` is a raw `fetch("/api/visits", {method: "POST", keepalive: true})` with the Bearer token when a session exists and `visitHeaders()` (`features/analytics/visit.ts`), called imperatively from the `useEffect` in `features/analytics/PageViewTracker.tsx` once per path change. It is never `api.post`: the client's 401 handler would clear the session over a measurement. Every response and error is ignored inside a `try/catch`, nothing is cached, retried or invalidated, and nothing calls `getVisitId` during render. The wrapper still lives in `src/api/`.
```ts
sendPageView(body);   // in an effect, result ignored; never inside useQuery/useMutation
```

### Query Keys in a Leaf Module
A helper imported by a hook must not read that hook's exported constants at module load: with the import cycle the value is still `undefined` when the helper's module-level code runs. Put shared query-key prefixes in a leaf module (`hooks/myScenesKey.ts` exporting `MY_SCENES_KEY`) imported by both the hooks (`hooks/useMyScenes.ts`, `hooks/useMyScene.ts`) and the helper (`features/scenes/invalidateSceneQueries.ts`). Not in `api/*.ts`, because many tests mock those modules with factories and the key would vanish.
```ts
// hooks/myScenesKey.ts — a leaf: imports nothing
export const MY_SCENES_KEY = "my-scenes";
```
