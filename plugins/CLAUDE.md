# Plugin Development Guide

Plugins are standalone web apps that run in iframes and communicate with the host via postMessage RPC. The host (a Next.js app in `src/frontend`) provides a Plugin SDK served at `/assets/plugin-sdk.js`, next to `/assets/plugin-ui.css`, on port 5173. Plugins themselves are Vite apps, independent of the host's framework.

## Project Structure

```
plugins/
  sdk.ts                # Shared SDK type declarations — all plugins import from here
  my-plugin/
    index.html          # Load SDK + plugin-ui.css in <head>, app entry in <body>
    manifest.json       # Plugin identity + extension points
    package.json
    vite.config.ts
    src/
      main.tsx          # Router with routes matching manifest paths
      domain.ts         # Plugin-specific domain types and mappers
      pages/            # One component per extension point path
```

## File Organization

- **`plugins/sdk.ts`** — Shared SDK types (`PluginSDKType`, `PluginContext`, `PluginObject`) and `getSDK()` helper. All plugins import from here. Never duplicate this file into individual plugins.
- **`src/domain.ts`** — Plugin-specific domain interfaces and mapper functions (e.g., `Warehouse`, `toWarehouse`). Keep domain logic separate from SDK types.
- **`src/pages/`** — One component per extension point path. No `sdk.ts` in individual plugins.

**Import conventions:**
```typescript
// SDK — always from shared
import { getSDK } from "../../sdk";
import type { PluginObject } from "../../sdk";

// Domain — from plugin's own domain file
import { toWarehouse } from "../domain";
import type { Warehouse } from "../domain";
```

The SDK path depends on file depth: `../../sdk` from files directly in `src/` (e.g. `src/main.tsx`), `../../../sdk` from `src/pages/*` and `src/components/*`.

## Quick Start

1. Copy `plugins/warehouse/` as a template
2. Update `manifest.json` with your plugin's identity and extension points
3. Update routes in `src/main.tsx` to match manifest paths
4. Register with the host (see [Development Workflow](#development-workflow) for the admin `Authorization` header)
5. Run dev server: `npm run dev`
6. Access via host sidebar or product detail tabs

## UI & Styling

Plugins must use the host's shared UI stylesheet to maintain visual consistency. Do not use inline styles for standard UI elements — use the provided CSS classes instead.

### Loading Host Styles

Add both the SDK and the UI stylesheet in your plugin's `<head>`:

```html
<script src="http://localhost:5173/assets/plugin-sdk.js" crossorigin></script>
<link rel="stylesheet" href="http://localhost:5173/assets/plugin-ui.css" />
```

**Plugins served by nginx on the host's domain** (`plugins/scenes`) use the literal same-origin paths instead, see [Plugins hosted by nginx](#plugins-hosted-by-nginx-pluginsscenes).

### Available CSS Classes

Wrap your plugin root in `tc-plugin` for base typography and color:

```html
<div class="tc-plugin">...</div>
```

**Buttons:**
- `tc-primary-button` — Primary action (matches the host app's `PrimaryButton` component)
- `tc-ghost-button` — Secondary/subtle action
- `tc-ghost-button tc-ghost-button--danger` — Destructive action (red text)

**Inputs:**
- `tc-input` — Text/number inputs
- `tc-select` — Dropdown selects

**Tables:**
- `tc-table` — Full table styling with blue uppercase headers, hover rows, borders
- Use `align="right"` on `<th>`/`<td>` for right-aligned columns
- `<tfoot>` gets automatic top border and bold text

**Badges:**
- `tc-badge tc-badge--success` — Green badge (e.g., "Product available")
- `tc-badge tc-badge--danger` — Red badge (e.g., "Product unavailable")

**Layout:**
- `tc-card` — White card with border and rounded corners
- `tc-section` — Section with bottom margin
- `tc-flex` — Flex row with gap
- `tc-error` — Red error text

### Example

```tsx
<div className="tc-plugin" style={{ padding: "1rem" }}>
  <h1>My Plugin</h1>
  <table className="tc-table">
    <thead><tr><th>Name</th><th align="right">Value</th></tr></thead>
    <tbody><tr><td>Item</td><td align="right">42</td></tr></tbody>
  </table>
  <button className="tc-primary-button">Save</button>
  <button className="tc-ghost-button tc-ghost-button--danger">Delete</button>
</div>
```

### Rules

- Always load `plugin-ui.css` — do not redefine button, table, or input styles inline
- Use `tc-primary-button` for all primary actions — it matches the host's `PrimaryButton` component exactly
- Wrap plugin root in `tc-plugin` for consistent typography
- Only use inline `style` for layout-specific concerns (padding, max-width, margins) that aren't covered by the shared classes

**Exception — panel plugins:** plugins rendered inside a host panel page (e.g. `add.event`) do not load `plugin-ui.css`. They ship their own `src/styles.css` that mirrors the host design tokens (colors, radii, spacing, font) so the iframe blends into the surrounding page. See `plugins/events/src/styles.css`.

## Manifest

The manifest is the single source of truth. Upload it via `PUT /api/plugins/{pluginId}/manifest`.

```json
{
  "name": "My Plugin",
  "version": "1.0.0",
  "url": "http://localhost:3001",
  "description": "What this plugin does",
  "extensionPoints": [...]
}
```

**Rules:**
- `pluginId` (from the URL path) must match `^[a-zA-Z0-9_-]+$`
- `url` must be HTTP or HTTPS
- `name` is required and non-blank

## Extension Points

### `menu.main` -- Sidebar Navigation

Adds a menu item to the host sidebar. Clicking it renders your plugin full-page in an iframe.

```json
{ "type": "menu.main", "label": "My Plugin", "icon": "warehouse", "path": "/", "priority": 100 }
```

- `path` is appended to your plugin's base URL
- `icon` is a [Lucide icon](https://lucide.dev/icons/) name in kebab-case (e.g., `"warehouse"`, `"shopping-cart"`, `"bar-chart"`, `"settings"`). Falls back to `plug` if omitted or unrecognized.
- `priority` controls sort order (lower = higher in menu)
- Your page receives context: `RENDER{"pluginId":"...","pluginName":"...","hostOrigin":"..."}`

### `product.detail.tabs` -- Product Detail Tab

Adds a tab to the product detail view. Your iframe receives the `productId`.

```json
{ "type": "product.detail.tabs", "label": "My Tab", "path": "/product-tab", "priority": 50 }
```

- Context: `PRODUCT_DETAIL{"pluginId":"...","hostOrigin":"...","productId":"42"}`
- Read `productId` via `thisPlugin.productId`

### `product.list.filters` -- Product List Filter

Adds a native filter control to the product list page. The host renders the control automatically based on `filterType` -- no plugin iframe needed.

```json
{ "type": "product.list.filters", "label": "In Stock", "filterKey": "stock", "filterType": "boolean", "priority": 10 }
```

- `filterKey`: The key in your plugin's `pluginData` on the product (e.g., `"stock"` → queries `pluginData->'yourPluginId'->>'stock'`)
- `filterType`: Controls the rendered UI and query operator:
  - `"boolean"` → Switch toggle, queries with `bool` operator
  - `"string"` → Text input, queries with `eq` operator
  - `"number"` → Number input, queries with `eq` operator
- `label`: Display label for the filter control
- `priority`: Sort order (lower = further left)
- No `path` needed -- the host renders controls natively

### `product.detail.info` -- Product Detail Info

Renders a plugin iframe below the product details card. Your component receives the `productId` and can display any custom info (availability badges, ratings, etc.).

```json
{ "type": "product.detail.info", "label": "Availability", "path": "/product-availability", "priority": 10 }
```

- `path` is appended to your plugin's base URL
- Context: `PRODUCT_DETAIL{"pluginId":"...","hostOrigin":"...","productId":"42"}`
- Read `productId` via `thisPlugin.productId`
- Use `thisPlugin.getData(productId)` to read your plugin's data on the product
- Keep the component compact (~60px height) — it renders inline below product details
- `priority` controls sort order (lower = higher)

### `add.event` -- Add Event Panel

Renders your plugin inside the host's `/add/event` panel page (reached from the `/add` hub). The plugin owns the whole create-event flow.

```json
{ "type": "add.event", "label": "Wydarzenie", "path": "/", "priority": 10 }
```

- `path` is appended to your plugin's base URL
- Context: `RENDER{"pluginId":"...","pluginName":"...","hostOrigin":"..."}` (same prefix as `menu.main`)
- The iframe has a fixed height set by the host; it does not resize to content, so the plugin must scroll inside its own root
- Upload images with `hostApp.uploadImage` and call `thisPlugin.done({ name })` when the flow finishes (the host shows a toast and returns to `/add`)
- Use your own CSS mirroring the host tokens instead of `plugin-ui.css` (see [UI & Styling](#ui--styling))

### `scene.editor` -- Own Scene Editor Page

Renders your plugin as a full-height panel page under a host top bar (`features/scenes/SceneEditorPage.tsx`): every logged-in user's own scene editor at `/scenes/new` and `/scenes/<id>`, reached from „Moje sceny” (`/scenes`) and from the „＋ Utwórz własną scenę” link in the group and term scene pickers. `plugins/scenes` declares it at `/mine`.

```json
{ "type": "scene.editor", "label": "Scena", "path": "/mine", "priority": 50 }
```

- The host frames `{path}/new` for `/scenes/new` and `{path}/<id>` for `/scenes/<id>` (`/mine/new`, `/mine/:id` in `plugins/scenes`). Context: `RENDER{"pluginId":"...","pluginName":"...","hostOrigin":"..."}`, with no scene fields: the scene id is in your route
- `/mine/new` creates the draft itself: it POSTs `/api/scenes` once (ref-guarded against the StrictMode double effect), then navigates with `replace` to `/mine/<id>`. Report routes with `thisPlugin.routeChange`: when the host sees `{path}/<uuid>` it rewrites its address to `/scenes/<uuid>` without reloading or remounting the frame, so the draft is created exactly once. Any failed creation reports `"idle"` (no draft exists yet); a 409 (the user's scene limit) shows the server message with no retry, other errors show a banner with „Spróbuj ponownie”
- **Host chrome.** The top bar owns „‹ Sceny”, the scene name, the save status („Zapisywanie…”, „Zapisano”, „Nie zapisano”) driven by your `thisPlugin.saveState(...)`, and „Usuń scenę” (the host confirms with the usage counts and deletes; do not build delete into the plugin). Do not render your own back link or page title in this mode. There is no done handler, so do not send `thisPlugin.done()`
- While your last `saveState` is not `"idle"`, the host holds navigation away from the page and leaving the document, with its unsaved-changes dialog. After a save reaches `"idle"` and when the page is left, the host refreshes its scene data, so the plugin needs no reload message
- The page mounts its only plugin message listener; without an enabled plugin declaring `scene.editor` the host shows „Kreator scen jest chwilowo niedostępny.” and the library, picker and rendering keep working
- A scene that is blocked by an admin is not framed at all (the host shows its own blocked card); the API answers the owner's writes to a blocked scene with 409
- Call the own scene API (`/api/scenes/{id}`, `PUT` with the `updated_at` token) with `hostApp.fetch`, and upload images with `hostApp.uploadImage` (see the allowlist below)

## SDK API

Load in your `index.html` `<head>`:

```html
<script src="http://localhost:5173/assets/plugin-sdk.js" crossorigin></script>
```

Import the shared type declarations in your TypeScript code:

```typescript
import { getSDK } from "../../sdk";

const sdk = getSDK();
```

### `thisPlugin` -- Plugin-scoped operations

```typescript
const { thisPlugin } = PluginSDK;

// Context shortcuts (sync) — preferred over getContext()
thisPlugin.pluginId                         // This plugin's ID
thisPlugin.pluginName                       // This plugin's display name
thisPlugin.productId                        // Current product ID (product-scoped extensions only)

// Full context object (sync) — use shortcuts above instead
thisPlugin.getContext()
// Returns: { extensionPoint, pluginId, pluginName, hostOrigin, productId? }

// Product-specific plugin data (namespaced per plugin)
await thisPlugin.getData(productId)         // Get this plugin's data on a product
await thisPlugin.setData(productId, data)   // Replace this plugin's data on a product
await thisPlugin.removeData(productId)      // Remove this plugin's data from a product

// Custom objects (plugin-owned collections)
await thisPlugin.objects.list(objectType)                              // List all objects of a type
await thisPlugin.objects.list(objectType, options?)                    // With entity filter/JSONB filter
  // options: { entityType?, entityId?, filter? }
  // filter format: "jsonPath:operator:value" (operators: eq, gt, lt, exists, bool)
await thisPlugin.objects.listByEntity(entityType, entityId, options?)  // Cross-type: all objects for an entity
  // options: { filter? }
await thisPlugin.objects.get(objectType, objectId)                    // Get single object
await thisPlugin.objects.save(objectType, objectId, data, options?)   // Create or replace
  // options: { entityType?, entityId? }
  // Omitting entityType/entityId clears any existing entity binding
await thisPlugin.objects.delete(objectType, objectId)                 // Delete

// Flow completion (fire-and-forget, returns void)
thisPlugin.done({ name })                   // Tell the host the flow is finished

// Unsaved work (fire-and-forget, returns void)
thisPlugin.saveState("saving")              // "idle" | "saving" | "error"

// Current route (fire-and-forget, returns void)
thisPlugin.routeChange("/templates/42")     // Path relative to the plugin base

// Note: Product list filters are now host-rendered from manifest metadata.
// No SDK call needed -- define filterKey/filterType in your manifest.
```

### `hostApp` -- Access host data

```typescript
const { hostApp } = PluginSDK;

await hostApp.getProducts({ category: 1, search: "foo", sort: "name,asc" })
await hostApp.getProduct(productId)
await hostApp.getPlugins()
await hostApp.fetch("/api/some-endpoint", { method: "POST", body: JSON.stringify(data) })
```

**`hostApp.fetch` restrictions:** Only `/api/` URLs allowed. Credentials stripped. Path traversal (`..`) rejected.

**`hostApp.uploadImage(url, file)`** posts a `Blob`/`File` as multipart form data (field `file`, built by the host):

```typescript
const res = await hostApp.uploadImage(`/api/events/${eventId}/banner`, file);
// { status, headers, body } — same envelope as hostApp.fetch; body is the raw response text
```

- Allowlisted URLs only, each with its own size limit; anything else rejects:
  - `/api/events/{uuid}/banner` — max 5 MB (event banner)
  - `/api/admin/scene-templates/{uuid}/background` and `/api/admin/scene-templates/{uuid}/avatar` — max 15 MB (scene uploads)
  - `/api/scenes/{uuid}/background` and `/api/scenes/{uuid}/avatar` — max 15 MB (own scene uploads; nginx also rate-limits them, 6 per minute per client address)
- MIME types `image/jpeg`, `image/png`, `image/webp`
- 60 s timeout (every other SDK call: 10 s): a slow upload can still reject on the client even though the server stored the file, so treat a timeout as "unknown" and let the user retry (a retry replaces the banner)

**`thisPlugin.done(payload?)`** is fire-and-forget. Only panel hosts with a done handler act on it (the `/add/event` page shows a toast with `payload.name` and returns to `/add`); other hosts, such as admin pages and the `scene.editor` page, ignore it.

**`thisPlugin.saveState(state)`** is fire-and-forget too (the `saveState` message; any value other than `"idle"`, `"saving"` or `"error"` is ignored). The host keeps one state per plugin. While it is not `"idle"`, the admin plugin page (`/admin/plugins/{pluginId}/…`) asks before navigating to a path outside the plugin and before the document is left (reload, closed tab), using the host's unsaved-changes dialog; navigation inside the plugin's own base path is not held back. Send `"saving"` while a save or its debounce is pending, `"error"` after a failed save, and `"idle"` once everything is saved. The host resets the state to `"idle"` when the plugin page unmounts. The `scene.editor` page (`/scenes/new`, `/scenes/<id>`) also shows the state as its save status and holds navigation the same way while it is not `"idle"`. This needs a host built with the current SDK (rebuild `web` in compose).

**`thisPlugin.routeChange(path)`** is fire-and-forget (the `routeChange` message). Send the plugin's own path relative to its base (React Router's `useLocation().pathname` under a `basename`) whenever it changes. The admin plugin page rewrites its URL to `/admin/plugins/{pluginId}{path}` without reloading the frame, so a reload or a shared link opens the same screen (the host already passes that path to the frame on load). Anything other than an absolute path of plain characters (`A–Z a–z 0–9 - . _ ~ /`, at most 256 characters, no `//` prefix, no `..` segment) is ignored, and so are other hosts. `plugins/scenes/src/main.tsx` (`RouteReporter`) is the reference. The `scene.editor` page acts on it too, but only for `{path}/<uuid>`: it rewrites its address to `/scenes/<uuid>` without reloading the frame.

## Data Storage Patterns

### Plugin Data (per-product)

Use `thisPlugin.getData/setData` to attach data to a product. Each plugin's data is namespaced -- you only see your own.

```typescript
// Store stock info on product #5
await thisPlugin.setData("5", { inStock: true, quantity: 42 });

// Read it back
const data = await thisPlugin.getData("5");
// { inStock: true, quantity: 42 }
```

- `setData` replaces the entire data node (not a deep merge)
- Data is stored in the product's `pluginData` JSONB column under your pluginId key

### Custom Objects (plugin-owned collections)

Use `thisPlugin.objects` for plugin-managed data that isn't tied to a specific product.

```typescript
// Create a warehouse
await thisPlugin.objects.save("warehouse", "wh-1", { name: "Main", address: "123 St" });

// List all warehouses
const warehouses = await thisPlugin.objects.list("warehouse");

// Use composite IDs for relationships
await thisPlugin.objects.save("stock", `${productId}-${warehouseId}`, {
  productId, warehouseId, quantity: 10
});
```

- Objects have a unique constraint on `(pluginId, objectType, objectId)`
- Save is an upsert -- creates if new, replaces if exists
- Use descriptive `objectType` names (e.g., "warehouse", "stock", "config")
- Use composite objectIds for natural keys (e.g., `{productId}-{warehouseId}`)

### Entity Binding (connecting objects to entities)

Bind custom objects to main entities (Product, Category) for server-side filtering:

```typescript
// Save stock bound to a product
await thisPlugin.objects.save("stock", `${productId}-${warehouseId}`, {
  productId, warehouseId, quantity: 10
}, { entityType: "PRODUCT", entityId: productId });

// List stock for a specific product
const stocks = await thisPlugin.objects.list("stock", {
  entityType: "PRODUCT", entityId: productId
});

// List ALL objects for a product (any type)
const allForProduct = await thisPlugin.objects.listByEntity("PRODUCT", productId);

// Filter by JSONB data values
const inStock = await thisPlugin.objects.list("stock", {
  entityType: "PRODUCT", entityId: productId,
  filter: "quantity:gt:0"
});
```

- Entity types: `PRODUCT`, `CATEGORY`
- Entity binding is optional -- omit options to use objects without binding
- Saving without entity options clears any existing binding (explicit intent model)
- Both `entityType` and `entityId` must be provided together or both omitted
- Filter format: `jsonPath:operator:value` (operators: eq, gt, lt, exists, bool)

## Domain Types

Each plugin keeps its domain types in `src/domain.ts`. Import `PluginObject` from the shared SDK to write mapper functions:

```typescript
import type { PluginObject } from "../../sdk";

export interface MyItem {
  objectId: string;
  name: string;
}

export function toMyItem(obj: PluginObject): MyItem {
  return { objectId: obj.objectId, name: obj.data.name as string };
}
```

## Context and Routing

The host passes context to your plugin via the iframe's URL hash fragment. The SDK parses this automatically. Your plugin code should:

1. Use `thisPlugin.productId`, `thisPlugin.pluginId`, etc. to read context values
2. Set up routes matching the `path` fields in your manifest
3. Each route renders the UI for that extension point

```tsx
// main.tsx
<Routes>
  <Route path="/" element={<MainPage />} />              {/* menu.main path="/" */}
  <Route path="/product-tab" element={<ProductTab />} />  {/* product.detail.tabs path="/product-tab" */}
  {/* product.list.filters -- no route needed, host renders natively */}
</Routes>
```

## Error Handling

- All SDK methods return promises that reject on failure (10 second timeout; `hostApp.uploadImage`: 60 seconds)
- Always wrap SDK calls in try/catch
- Show errors to the user -- don't swallow them silently
- When running standalone (not in iframe), the SDK provides a fallback context but messages will time out

## Development Workflow

**Shortcut:** from the repo root run `npm run install:all` once (installs the host frontend and every plugin: warehouse, box-size, ai-description, events, scenes). `npm run dev:all` then stops the compose `backend` and `matcher` and starts the host frontend (`next dev` on :5173, whose `predev` step builds the SDK), the backend (uvicorn on :8080) and the matcher in one terminal with prefixed logs; Ctrl+C stops them all. It starts **no plugin**: run each plugin you work on in its own terminal (`npm --prefix plugins/<name> run dev`, e.g. `npm --prefix plugins/scenes run dev`). Manifests are still registered once per database (step 4). A new plugin needs its own entry in `install:all`. The steps below are the manual equivalent for a single plugin.

1. Start the backend (`docker compose up` from the repo root, backend on :8080, or uvicorn on :8080), then the host: `cd src/frontend && npm run dev` (`next dev -p 5173`; it forwards `/api`, `/oauth2/*` and `/.well-known/*` to `BACKEND_INTERNAL_URL`, default `http://localhost:8080`). Plugins load the SDK from :5173, so use the dev server for plugin work; the compose stack serves the host through nginx on :5174
2. Build the SDK: `npm run dev` and `npm run build` already run `npm run build:sdk` first, which writes `plugin-sdk.js` into `src/frontend/public/assets/` (git-ignored) so :5173 serves `/assets/plugin-sdk.js`. Run `cd src/frontend && npm run build:sdk` again after any SDK change while the dev server keeps running
3. Start your plugin: `cd plugins/my-plugin && npm run dev`
4. Register manifest once (requires a token with `PLUGIN_MANAGEMENT` or `ADMIN`):
   ```bash
   curl -X PUT http://localhost:8080/api/plugins/my-plugin/manifest \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer <admin-token>" \
     -d @manifest.json
   ```
   Getting `<admin-token>`: log in (`POST /api/auth/login` with `email`/`password`, or through the host UI) as an account holding `ADMIN` or `PLUGIN_MANAGEMENT`, then copy `token` from the login response or `localStorage.auth_token` in the host tab's devtools. The dev `admin` account (seeded in `0002_seed_dev_users.py`, password in that migration's docstring; `ADMIN` restored by `0043`) has no email in its profile, and login is by email, so set one first, e.g. `UPDATE user_profiles SET email = 'admin@localhost' WHERE account_user_id = (SELECT id FROM users WHERE username = 'admin');`. Never commit or paste a real token.
5. Access your plugin through the host app (sidebar, product tabs, `/add/event`, etc.)
6. Re-register manifest after changes to extension points

**Events plugin (`plugins/events`):** `cd plugins/events && npm install` once, build the SDK (step 2), `npm run dev` (port 3004), then register it under the plugin id `events`, i.e. `PUT /api/plugins/events/manifest` with `-d @plugins/events/manifest.json`. Symptoms: no registered/enabled manifest → `/add/event` shows "Plugin wydarzeń jest niedostępny"; no SDK build (`/assets/plugin-sdk.js` missing) → a blank iframe, or host calls that never answer and time out.

**Dev ports:** 3001 warehouse, 3002 box-size, 3003 ai-description, 3004 events, 3005 scenes. Pick a free port for a new plugin and use it in both `vite.config.ts` and the manifest `url`.

### Plugins hosted by nginx (`plugins/scenes`)

`plugins/scenes` is not run from its dev server in production: the compose `frontend` image (`src/frontend/nginx.Dockerfile`, context = repo root) builds it and serves `dist` at `/plugins/scenes/` on the host's own domain, with deep links falling back to its `index.html` (sent with `Cache-Control: no-cache`; the hashed files under `/plugins/scenes/assets/` keep the default caching).

- **Base path.** `vite.config.ts` sets `base: "/plugins/scenes/"` for `vite build` and `"/"` for the dev server; `src/main.tsx` passes `import.meta.env.BASE_URL` to `BrowserRouter` as `basename`. The host's `PluginFrame` resolves a manifest `path` relative to the manifest `url`, so a `url` with a base path keeps it.
- **SDK and CSS from literal same-origin paths.** `index.html` loads `<script src="/assets/plugin-sdk.js">` (a classic script, not `type="module"`, so Vite leaves it unbundled) and `<link rel="stylesheet" href="/assets/plugin-ui.css">`. In production nginx sends `/assets/*` to `web`, which serves both from `public/assets`. In dev, `server.proxy: { "/assets": "http://localhost:5173" }` forwards them to the host's dev server; the plugin's own build assets live under `/plugins/scenes/assets/`, so they never collide.
- **Why not `.env.*` files** with a `VITE_…` host URL: the root `.gitignore` and `.dockerignore` exclude `**/.env*`, so the nginx image build would never see them. Keep the URLs literal.
- **Shared code.** The plugin imports only `src/frontend/src/features/scenes/sceneLayout.ts` (geometry, `defaultLayout()`) by relative path. It must stay import-free (the plugin's `tsc -b` follows every import), `server.fs.allow` includes the repo root for the dev server, and `src/frontend/nginx.Dockerfile` copies that file to the same relative path before `npm run build`. A new shared file needs the same `COPY` line and a check with the plugin's `npx tsc -b` and `npx vite build`.
- **Autosave errors.** In `useSceneAutosave` only a 409 on the scene PUT (stale token) is a conflict („Odśwież”, queue cleared). A 409 on an upload or DELETE (storage off, a blocked scene) is an ordinary error: the server message is shown, the failed op is dropped and queued layout PUTs are kept for „Ponów”.
- **Registration.** Dev: `PUT /api/plugins/scenes/manifest -d @plugins/scenes/manifest.json` (`url` `http://localhost:3005`). Every other environment registers the same manifest with its absolute URL including the trailing slash, e.g. `"url": "https://<host>/plugins/scenes/"`. Re-register after the manifest changes, in every environment: it declares `menu.main` (`/`, the admin template editor) and `scene.editor` (`/mine`, the users' own scene editor). Until the `scene.editor` point is registered, `/scenes/new` and `/scenes/<id>` show „Kreator scen jest chwilowo niedostępny.”.
- **SDK bundle.** `src/frontend/public/assets/plugin-sdk.js` is git-ignored and rebuilt by `npm run build:sdk` (run by `predev`/`prebuild`), so a change to the SDK (such as its context shape) reaches production only with a rebuilt `web` image.
- **Tests.** `npm test` (`vitest run`) with `environment: "jsdom"` and `src/test/setup.ts`, which loads `@testing-library/jest-dom/vitest` and stubs `window.PluginSDK` with `vi.fn()`s before any module calls `getSDK()`; tests use `fireEvent` (no `user-event`). The Vitest/Testing Library versions are pinned to `src/frontend`'s.

## Reference Plugins

### Warehouse Plugin

`plugins/warehouse/` is a working example demonstrating:
- Warehouse CRUD via `thisPlugin.objects` (type: "warehouse")
- Stock tracking via `thisPlugin.objects` with composite keys (type: "stock")
- Product list from `hostApp.getProducts()`
- Product detail tab reading `productId` from context
- Host-rendered boolean filter via manifest `filterKey`/`filterType`
- Lucide icon (`"warehouse"`) in sidebar via manifest `icon` field
- Host UI stylesheet (`plugin-ui.css`) for consistent button, table, input, and badge styling
- Domain types in `src/domain.ts` separate from shared SDK

### Box Size Plugin

`plugins/box-size/` is a minimal example demonstrating:
- Per-product data via `thisPlugin.getData/setData` (no custom objects needed)
- Product detail tab (`product.detail.tabs`) with a form for editing box dimensions (L×W×H)
- Product detail info badge (`product.detail.info`) showing "Box: 120cm/12cm/48cm"
- Domain types and formatters in `src/domain.ts`
- Validation and error handling in the save flow

### Events Plugin

`plugins/events/` (port 3004) is a panel plugin demonstrating:
- The `add.event` extension point rendered in the host's `/add/event` page
- Creating an event through `hostApp.fetch`, then uploading its banner with `hostApp.uploadImage`
- Ending the flow with `thisPlugin.done({ name })`
- Own `src/styles.css` mirroring host tokens instead of `plugin-ui.css`, scrolling inside a fixed-height iframe
