## Components

### Single Responsibility
Each component should do one thing well.

### Reusability
Design components to work across different contexts with configurable props.

### Composability
Build complex UIs by combining smaller components rather than creating monoliths.

### Clear Interface
Define explicit, documented props with sensible defaults.

### Encapsulation
Keep implementation details private; expose only what's necessary.

### Consistent Naming
Use descriptive names that indicate purpose and follow team conventions.

### Local State
Keep state as close to where it's used as possible; lift only when needed.

### Minimal Props
If a component needs many props, consider composition or splitting it.

### Documentation
Document usage, props, and examples to help team adoption.

### Feature Folders and Thin Route Files
Feature code lives in `src/features/<domain>/` (pages, views, view states and feature hooks); shared UI lives in `src/components/{layout,shared}/`. `src/app/` holds route files only (`page.tsx`, `layout.tsx`, `not-found.tsx`): a page renders one feature entry and holds no feature logic.
A page that needs server data for `generateMetadata` or the organizer palette is a server component that wraps a `"use client"` feature entry, and reads the backend only through `src/api/server.ts` (see `data-fetching.md`). Example: `src/frontend/src/app/(public)/[slug]/event/[eventId]/page.tsx` around `features/events/EventPage.tsx`.
A page made of independent sections may compose them in the route file: the server `page.tsx` reads `params`, passes them as props to one `"use client"` entry that loads the data, resolves the view and provides it through a context, and lists the section blocks as that entry's children, with no logic of its own. Each block reads the context, renders its part of the one resolved view (never re-deriving it) and returns `null` when it has nothing to show. Blocks are coarse, one per page section and one file each in `features/<domain>/<page>/blocks/`; a helper used by only one block lives in that block's file instead of becoming another block. The route's `loading.tsx` reuses the entry's skeleton, the entry calls `notFound()` (from the facade) for the route's `not-found.tsx` and throws a typed error (`ItemLoadError`) for its `error.tsx`, whose retry resets the failed query before `reset()`. Tests render the real route file with `src/test/itemRoute.tsx`. Examples: `app/(public)/[slug]/product/[id]/` around `features/product/ItemPage.tsx` and `features/product/blocks/`; `app/(public)/[slug]/group/[groupId]/term/[termId]/` around `features/terms/TermPage.tsx` and `features/terms/blocks/`, where only the `content` view renders the blocks (`src/test/termRoute.tsx`); `app/(public)/[slug]/event/[eventId]/` around `features/events/EventPage.tsx` and `features/events/blocks/` (`src/test/eventRoute.tsx`).
A page that only calls server `redirect()` (a legacy URL) never sits under a layout that withholds `children` during server rendering (`ClientOnly`, a loading gate): there the redirect becomes a client redirect with status 200. Put such pages in a route group outside that layout, as `admin/(shell)/` and `product/[id]/(item)/` do.

### Component Modules Export Only Components
A `.tsx` component module exports only components (ESLint `react-refresh/only-export-components`, switched off only for `src/app/` route files, `src/routing/` and `src/test/renderWithRoute.tsx`). Helpers shared by sibling components are exported as small components (e.g. `FullDateLine`, `DateChip`, `TileLink` in `features/search/TermSearchTile.tsx`) or moved to a non-component `*.ts` module; never export plain functions or constants from a component file.

### Router Access Only Through the Facade
Components and hooks reach the router only through `src/routing/navigation.tsx`: `useAppNavigate`, `Link`, `Navigate`, `useAppParams`, `useAppPathname`, `useAppSearch`, `useAppSearchParams`, `useAppHash`, `useNavigationGuard`, `useHasInAppHistory`, `useRouterRefresh`, `notFound`. Path builders and `PROTECTED_PREFIXES` live in `routing/paths.ts`. Never import `next/navigation` or `next/link` in feature code; ESLint `no-restricted-imports` allows them only in `src/routing/`, `src/app/` (server `redirect()`/`notFound()`) and the test mocks.
State handed to the next page goes through `navigate(to, { state })` or `<Link state>` and is read once with `useNavigationState<T>()`; it is lost on a hard reload, so the target page must render without it. Search-param-only updates pass `scroll: false` to keep the scroll position.
```tsx
const navigate = useAppNavigate();
navigate(eventPath(event.author_slug, event.id), { state: { toast: savedToast(event) } }); // EventCreateView
const state = useNavigationState<unknown>(); // EventPage: null on reload or a later visit
```

### Leave the Client Router After a Session Change
After login, registration or logout, leave the Next client router with a full page load: the facade's `<Navigate to=… replace reload />` (implemented by `replaceDocument` in `src/routing/documentNavigation.ts`) on the way in, `window.location` on logout. Next's client route cache keeps the proxy's guest redirect (`src/proxy.ts` `PROTECTED_PREFIXES` → 307 to `/login?returnTo=…`) for a protected URL the guest visited, and `router.replace`/`router.refresh()` do not clear the route cache.
Guest-facing links to protected URLs point straight at `authPath(...)` instead of relying on the proxy redirect.
Reference: `src/auth/AuthGuard.tsx`; tests `src/test/AuthGuard.test.tsx`, `src/test/auth.test.tsx`.

### Server-Safe Rendering
Components on server-rendered routes must not touch `window`, `document`, `localStorage` or `sessionStorage` during render or at module load. Read browser-only values with `useClientValue(read, serverValue)` or `useOrigin()` from `src/lib/useClientValue.ts`, and write to storage only in effects or handlers. Every `useSyncExternalStore` call passes a `getServerSnapshot` (the third argument): without it, React throws while server rendering. Wrap a subtree that cannot render on the server in `routing/ClientOnly.tsx`. Chrome that renders only for a logged-in user gets a `renderToString` case with `initialToken` in `test/ssrSafety.test.tsx`.
```ts
const openSheetCount = useSyncExternalStore(subscribeOpenSheets, getOpenSheetCount, () => 0);
const origin = useOrigin(); // "" while server rendering
```

### Pages With Several Screens: One View State
A page that shows mutually exclusive screens derives ONE discriminated view state in a pure function `resolve…View(...)`, kept in a separate `*ViewState.ts` file.
The page component only `switch`es over `view.kind` and renders one view component per state.
Do not scatter `if` checks across the JSX, and do not let a child component re-derive which screen it is.
Test the resolver as a table with `it.each`, one row per state, including edge cases such as stale or refresh-error states.
Flows and side effects tied to the state (URL params, storage, mutations) live in a dedicated hook that takes `view.kind`, not in the page.
Narrow sub-unions with `Extract<…>` for views that handle several states.
Examples: `src/frontend/src/features/terms/termViewState.ts`, `features/terms/TermPage.tsx`, `features/terms/hooks/useJoinCodeLink.ts`, `test/termViewState.test.ts`.

```ts
export type TermViewState =
  | { kind: "loading" }
  | { kind: "notFound" }
  | { kind: "error" }
  | { kind: "content"; group: PublicCircleResponse; isAttending: boolean }
  | { kind: "loginRequired"; group: PublicCircleResponse; refreshError: string | null }
  | { kind: "enterCode"; group: PublicCircleResponse; refreshError: string | null }
  | { kind: "refreshFailed"; group: PublicCircleResponse };

const view = resolveTermView(state, isStale);
switch (view.kind) {
  case "loading": return <TermPageSkeleton />;
  case "notFound": return notFound();
  case "error": throw new TermLoadError(TERM_LOAD_ERROR);
  case "content": return <TermContent view={view} ...>{children}</TermContent>;
  default: return <PrivateTermView view={view} ... />;
}
```

### Code Shared With plugins/scenes
The only file the scenes plugin imports from `src/frontend` is `features/scenes/sceneLayout.ts` (geometry and `defaultLayout()`). Such a file must have no imports at all, because the plugin's `tsc -b` follows every import into app code.
`src/frontend/nginx.Dockerfile` copies it to the same relative path before the plugin build; a new shared file needs the same `COPY` line and a check with the plugin's `npx tsc -b` and `npx vite build`.
Share code this way only when host and plugin must not drift.
