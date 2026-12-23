# Apiary Architecture

## Overview

Apiary provides access to multiple APIs (REST/GRPC/databases) in a "two pane" setup (query -> result), plus markdown editor/viewer and diff capabilities. Electron main process executes request plugins; the frontend is vanilla TypeScript with direct DOM APIs. Target: individual developers.

## Directory Structure

```
apiary/
├── main.ts                 # Electron main process: BrowserWindow + ipcMain.handle() wiring
├── preload.ts              # contextBridge: exposes window.api / window.versions to the renderer
├── global.d.ts             # Api interface + window.api declaration (the typed IPC contract)
├── main/                   # Backend (runs in the Electron main process)
│   ├── api.ts              # API façade: entry CRUD, emptyRequestForKind, Perform dispatch, source sub-APIs
│   ├── db.ts               # JSON DB (db.json): entry CRUD, response history, format migration
│   └── database/           # Plugin modules, one file per request kind (+ *_test.ts unit tests)
│       ├── http.ts, sql.ts, grpc.ts, redis.ts, jq.ts, md.ts, diff.ts
│       ├── sql_source.ts, http_source.ts, mcp.ts
│       ├── sql_plan.ts     # EXPLAIN text -> unified SQLPlan operator-tree parsers (one per SQL backend)
│       └── connection_pool.ts # generic connection pool engine (shared by mcp.ts, redis.ts and the sql.*.ts backends)
├── renderer/               # Frontend (vanilla TypeScript, no framework)
│   ├── App.ts              # Layout mount, command palette, keyboard shortcuts, panelkaFactory
│   ├── store.ts            # Central state (requests, layoutConfig, activeComponentID)
│   ├── lastConnection.ts   # Last-used connection fields per kind (localStorage), seeded into new requests
│   ├── Sidebar.ts          # Sidebar shell
│   ├── sidebar/            # tree.ts, contextMenu.ts, shared.ts (pure view modules)
│   ├── plugins/            # Frontend plugin registry: index.ts (registry), source.ts (source Item tree, virtual keys, listing facade), cache.ts (source cache engine), frames.ts (shared viewer-frame scaffolds), one <kind>/ dir per kind (index.ts registration + viewer.ts frame UI)
│   ├── layout/             # Custom layout manager (panes/stacks/tabs/splitters): manager.ts (LayoutManager, drop/splitter logic), items.ts (item classes against the ManagerOps interface)
│   ├── components/         # Reusable N* components (CommandPalette, TableView, ViewJSON, ...)
│   ├── lib/                # utils.ts (signal, m), styles.ts (css/css.raw), localStorage.ts, notification.ts
│   ├── EditorSQL.ts        # SQL editor (shared, imported by the sql plugin's viewer)
│   ├── api.ts              # Typed window.api wrapper
│   └── e2e/                # Playwright specs
├── shared/                 # Code shared by main + renderer
│   ├── types.ts            # Kind enum, Request/Response/History types (imported as @/types.ts)
│   └── option.ts, result.ts, jq.ts
├── scripts/                # build.ts, ci.ts
└── docs/dev/               # Developer documentation
```

## Key Modules

### Backend: Plugin Modules (`main/database/`)

**Contract**: each plugin is a module exporting a `send(data)` function plus an `EmptyRequest` template.

`main/api.ts` routes kinds:
- `emptyRequestForKind(kind)` returns the default data; `Create(path, kind, data?)` and `CreateDraft(kind, data?)` spread the optional seed fragment (renderer's last-connection record) over it, so fields outside the fragment keep the kind's default
- `Perform(id)` dispatches to the plugin module's `send` and returns the shared `t.HistoryEntry` (timestamps, kind, request, response) to the renderer; history is per-tab and transient, never persisted to `db.json`
- Source/tool kinds are exposed through dedicated sub-APIs instead of `Perform`: `api.GRPC`, `api.SQLSource`, `api.HTTPSource`, `api.MCP`
- `HTTPSource.ListEndpoints` feeds both the sidebar and the source form's endpoint count or load error. Editing the spec invalidates the listing. The cache ignores responses superseded by a newer fetch or invalidation. `GenerateExampleRequest` applies source credentials when opening an endpoint. `PerformVirtualEndpoint` takes the source ID and the complete edited HTTP request, including an empty headers list if the user cleared it.
- `MCP.CallTool` returns the SDK-validated `MCPToolResult` across IPC. The tool viewer renders content blocks, structured output and tool errors, and opens the full result in `ViewJSON` on demand.
- Mutating entry points serialize one-at-a-time behind a promise queue: `db.ts` persists by whole-file load-modify-save, so concurrent operations would interleave at await boundaries and the last `save()` would silently drop the other's changes. Persistence is debounced: the loaded db stays in memory as the source of truth and near-time mutations coalesce into a single disk write (`save()` schedules one, `flushSave()` forces it on quit); read-only access is unqueued and reads the in-memory state, revalidated against the file mtime so external rewrites of `db.json` (e2e seeding, hand edits) are picked up

**Plugins**:
| Kind       | File           | Executed by                | Response history |
|------------|----------------|----------------------------|------------------|
| HTTP       | http.ts        | `Perform` -> `send`        | Yes              |
| SQL        | sql.ts         | `Perform` -> `send`        | Yes              |
| GRPC       | grpc.ts        | `Perform` -> `send`        | Yes              |
| JQ         | jq.ts          | `Perform` -> `send`        | Yes              |
| Redis      | redis.ts       | `Perform` -> `send`        | Yes              |
| MD         | md.ts          | `Perform` -> `send`        | Yes              |
| DIFF       | diff.ts        | `Perform` -> `send`        | Yes              |
| SQLSource  | sql_source.ts  | `api.SQLSource.*`          | No (on demand)   |
| HTTPSource | http_source.ts | `api.HTTPSource.*`         | No (on demand)   |
| MCP        | mcp.ts         | `api.MCP.*`                | No (on demand)   |

Kind identifiers are defined by the `Kind` enum in `shared/types.ts`. The `KindTypes` table in the same file is the single source of truth mapping a kind to its wire types: `RequestData` (the tagged request union), `HistoryEntry` (the perform result), `DraftableKind` and the db storage envelope (`main/db.ts` `Request`) are all derived from it - adding a kind means adding a row here, never a parallel union elsewhere. Untagged per-kind data (what db sections store and what Create/Update accept) is `RequestPayload`.

### Frontend: Request UI Modules

**Files**: one `viewer.ts` per kind inside `renderer/plugins/<kind>/` (the former `renderer/Request<Kind>.ts` files); kind-specific viewer components colocate in the plugin dir (e.g. `plugins/mcp/tool.ts`), shared ones stay in `renderer/components/` (`TableView.ts`, `EndpointViewer.ts`)

Each module follows the same factory interface:
```typescript
function Request<Kind>(
  el: HTMLElement,
  show_request: Signal<boolean>,
  on: {update, send},
): {loaded, push_history_entry?, performError?, unmount}
```

**Pattern**: These are intentionally separate files despite similar structure. They differ in:
- Request form rendering
- Response display (table for SQL, text for HTTP, etc.)

The deletion test: these are pass-throughs but that's OK - they're UI adapters, not shallow logic.

`panelkaFactory` in `renderer/App.ts` dispatches kind -> module via the plugin registry's `frame` hooks and is registered as the layout component factory for request panes. Source panes get their viewer components (shared ones from `renderer/components/`, kind-specific ones colocated in the plugin dir) from the plugin registry's `viewers` records, which `App.ts` turns into layout factories.

### Frontend: Headless Hooks (`renderer/hooks/`)

DOM-free state logic shared by components and plugin viewers:

- `useRequest<T>` - request state: `update(patch)` applies an optimistic merge and hands the merged request to the persistence callback; transactional — both the store and the hook roll back when persistence fails (the store throws `PersistRevertedError` carrying the state it reverted to; a newer update having started makes a failure stale). `loading` counts in-flight updates; `requestSignal` exposes the loaded request so plugin viewers can seed it directly (the one sanctioned direct `signal` write without a `sub` watcher).

### Frontend: Sidebar + Source Items

- `renderer/Sidebar.ts` - sidebar shell
- `renderer/sidebar/tree.ts` - tree rendering of request paths (persists expanded keys via `lib/localStorage.ts`; dir keys are full paths); renders rows in the order `List` emitted (manual order plus name-sorted fallback - no client-side re-sort), wires drag-and-drop drops through `sidebar/drop.ts`, and delegates all source data to the `renderer/plugins/source.ts` facade
- `renderer/sidebar/drop.ts` - pure drop→move resolution: drop geometry (node + before/inside/after) against the current tree becomes a `Move` payload (drag ref, target dir, full target order, renamed paths, dirs to expand); virtual items and no-op/invalid drops are rejected
- `renderer/sidebar/contextMenu.ts`, `shared.ts` (pure view modules; menu entries come from the plugin registry, "Refresh" from the facade's `sourceRefreshable`/`sourceRefresh`)

### Frontend: Plugins (`renderer/plugins/`)

Every request kind is also a frontend plugin. The registry drives everything that is "data about a kind" in the sidebar, context menu and command palette:

- `renderer/plugins/cache.ts` - shared engine, no registry/store imports: `createSourceCache<Entry>(fetcher, errorTitle)` (flat `Entry[]` cache with a staleness window `STALE_AFTER`, a `changed` version signal, `fetch`/`ensureFresh`/`invalidate`/`seed`/`get`) plus `listChildren` (listing-thunk body: serves current entries as `Item`s, fetches fire-and-forget when stale) and `isStale`
- `renderer/plugins/source.ts` - the source-item seam in one module, and the single one the sidebar consumes. Item side: the `Item` node type, the virtual-key codec (`composeVirtualKey`/`parseVirtualKey` with `:` escaping, so item keys like HTTP `GET /user/:id` round-trip), materialization of a root `Item` into `TreeOption`s gated by the expanded-key set (collapsed folders are never fetched; empty listings become disabled "Loading..."/"(None)" placeholders; keys are pure identity — structure is explicit via `children`, each level renders childless items first, then folders, label-sorted within each class), and click resolution (`resolveIn`, exact key match per segment). Facade side: `sourceBadge(id)` (the kind badge, carried by the kind's root item), `sourceChildren(id, expanded)`, `sourceResolve(sourceID, segments)`, `sourceRefreshable`/`sourceRefresh`/`sourceIsLoading`, resolving the kind's `Plugin.root(id)` via the registry and store
- `renderer/plugins/index.ts` - explicit central registry: `plugins` array (one `Plugin` per kind) and the `pluginsByKind` map
- `renderer/plugins/<kind>/index.ts` - one module per kind: always `{kind, frame, root, viewers}` (`frame` mounts the kind's `viewer.ts` UI factory into a pane; performable kinds add the shared eye toggle via `tabModifiers: [eyeTabModifier]` from `plugins/tab.ts`, source kinds take only `update` and declare no `tabModifiers`, hence no eye; `root(id): RootItem` returns the kind's invisible root carrying the kind badge — the facade renders it on sidebar request rows and the command palette; kinds with sidebar source listings give the root pure-factory `children` thunks serving items from kind-private caches (fire staleness-guarded fetches; MCP eagerly fetches all three listings on row expansion, tools/prompts/resources in three separate caches fed by one deduped IPC call), other kinds a badge-only root; `viewers` maps `componentType` -> factory for item viewer panes, empty for kinds without them, deduped and titled via `store.openViewer`); optionally `menuEntries` (context-menu entries, e.g. "Copy as curl"). The dir holds the registration plus the kind's UI: `viewer.ts` (the frame factory), optionally extra viewer components (e.g. `mcp/tool.ts`, `mcp/resource.ts`), kind-private source caches (e.g. `mcp/item.ts`) and colocated tests

Adding a new kind means adding one `renderer/plugins/<kind>/` (an `index.ts` with the `Plugin` object plus a `viewer.ts` UI factory) and registering it in `renderer/plugins/index.ts`; no `switch (kind)` edits anywhere else.

### Frontend: Store

**File**: `renderer/store.ts`

Handles:
- Request state (`requests`, `loadedRequests`)
- Layout state (`layoutConfig` (zod-validated, persisted), `activeComponentID`, tab navigation)

All backend access goes through `renderer/api.ts` -> `window.api`.

### Frontend: Last-used connections

**File**: `renderer/lastConnection.ts`

Per-kind localStorage record of the connection fields (HTTP `url`, SQL/SQLSource `dsn`+`database`, Redis `dsn`, gRPC `target`, HTTPSource `serverUrl`) seen at the perform/update call sites in `store.ts`. `createRequest`/`createDraft` read it back and pass the fragment through the optional `Create`/`CreateDraft` data argument, which the main process spreads over `emptyRequestForKind`; kinds without a connection target (MCP, jq, md, diff) are never recorded, and each kind tracks only its own fragment.

### App settings

**Backend**: `main/settings.ts` (facade: `main/api.ts` `Settings.Get`/`Settings.Set`; contract in `global.ts` as `t.Settings`)

`settings.json` lives next to `db.json` (same directory, so `APIARY_DB_PATH` moves both). `get()` is a pure read: missing or unparseable file (or a field of the wrong type) yields `defaultSettings` per field; unknown fields pass through so a file written by a newer build survives a rewrite. Reads never materialize the file - the first `set()` (atomic tmp+rename, like db.ts) creates it, keeping settings reads side-effect-free for `http.send()`, which consults `httpTimeoutSec` on every perform. No caching: the file is tiny and external hand edits are visible immediately.

**Frontend**: `renderer/settings.ts` (state + the settings tab view)

`settings` signal (null until first `Settings.Get`) plus `loadSettings`/`updateSettings`. The settings tab is not a request Kind: it is the `SETTINGS_TAB` layout componentType (persisted in saved layouts like any tab, so it restores on restart), opened at most once via `store.openSettings()` (focus existing or create) from the sidebar gear, the command palette and `Ctrl+,`, registered as a factory in `App.ts` next to `REQUEST_TAB`.

Renderer appearance preferences live under `appearance` in the Electron profile's local storage. The accent tints the shared CSS variables. Explorer markers, editor size and the optional shortcut bar update in place. The top toolbar stays visible in both shortcut modes. Opening the request picker reads cached source children through `Item.cached` without starting network requests.

### Frontend: App

**File**: `renderer/App.ts`

Handles:
- Main layout mount
- Command palette
- Keyboard shortcuts use Mousetrap through `renderer/lib/keys.ts`. `appKeys` applies the modal guard after preventing the default action and skips inputs and textareas. `localKeys` scopes component actions to their element. CodeMirror handles editor commands and lets Ctrl+Enter bubble for sending.
- Modal dialogs (create, rename)
- `panelkaFactory` (kind -> plugin.frame dispatch)

### Frontend: LocalStorage

**Extracted module**: `renderer/lib/localStorage.ts`

Provides clean interface:
```typescript
useLocalStorage<T>(key: string, init: T): {get value(), set value()}
```

Used by the sidebar tree for persisting expanded keys and by the store.

### Sidebar tree order and drag-and-drop

Directories are implicit: they exist only as path prefixes of request records. The db.json v3 `tree` section (`Record<dirPath, TreeChild[]>`, `TreeChild = {r: id} | {d: name}`) overlays a manual child order per directory; children missing from it (new/renamed/moved-in records) render name-sorted after the listed ones, so CRUD needs no order bookkeeping — `rename`, `Delete`, `DeleteDir` and `load` merely prune entries whose record or dir vanished. `List` builds the ordered nested `Tree` (`{entries: {kind: "dir", name, tree} | {kind: "req", id}[]}`). A directory is deleted with `DeleteDir`, whose argument is the directory key - the full dir path with a trailing `/`; that key form makes the root (`""`) unaddressable, so a whole-subtree delete always names a real directory. It removes every request whose path starts with the key (a request whose path equals the dir name is a sibling, not a child) and reports not-found for anything that is not a directory key. Drag-and-drop moves are one transactional `Move(drag, toDir, order)` IPC: the backend renames the dragged request's `Path` (or prefix-renames every path under a dragged dir, refusing self/descendant targets and collisions), validates `order` against the post-rename children and persists it; the renderer computes the payload with the pure `sidebar/drop.ts` resolver (dir keys in the sidebar are full paths, virtual source items are neither draggable nor drop targets, drop on empty sidebar space moves to root, and the drop target's dir chain is expanded so the moved item stays visible).

### Draft requests

A draft is a real `db.json` record of a performable kind (`shared/types.ts` `DraftableKinds`) that is a member of the dedicated `drafts` section (`[{id, n}]` on disk; in memory `load()` returns a `DB` struct carrying it as `drafts: Record<RequestID, number>` next to `requests`). Drafts never appear in the sidebar tree or the Open palette; their open tab is the only referent, and its lifetime bounds the record's: closing a draft tab (close button or Ctrl+W) deletes the record via `Delete`, saving a draft is `Rename` to a real path (which also removes it from the drafts section), duplicating a draft creates a new draft. The record's `Path` holds the cosmetic tab title (`draft N`, `n` allocated by max-scan over live drafts). Backend surface: `CreateDraft(kind, data?)` (validates the kind, defaults via `emptyRequestForKind`). `List` returns live drafts as a separate `Drafts` map (id -> n); the renderer keeps it as `store.drafts` and detects drafts through `store.isDraft`, styles their tab titles pale gray, and keys tab liveness in the previews watcher (not the tree) so draft tabs survive tree refreshes. There is no dedicated sweep IPC: after tab restore the renderer sweeps orphaned drafts (live drafts whose tab did not restore) itself, deleting each through the regular `Delete` path.

### Electron IPC (`main.ts` + `preload.ts` + `global.d.ts`)

- `main.ts`: one `ipcMain.handle()` per channel - entry CRUD (`List`, `Get`, `Create`, `Duplicate`, `Read`, `Rename`, `Move`, `Update`, `Delete`, `DeleteDir`), `Perform`, namespaced channels (`GRPC.*`, `SQL.*`, `SQLSource.*`, `HTTPSource.*`, `MCP.*`), and `Settings.Get`/`Settings.Set`
- `preload.ts`: `contextBridge.exposeInMainWorld("api", api)` mirrors every channel (plus `versions`)
- `global.d.ts`: the `Api` interface - the declared IPC contract. Note `skipLibCheck` leaves `.d.ts` internals unchecked by both `bun check` and `tsc`; the compile-checked binding is `preload.ts`'s `const api: Api` assignment, which mirrors every signature.

## Data Flow

User -> renderer state (store/signals) -> `window.api` (IPC invoke) -> `main.ts` handler -> `main/api.ts` -> plugin `send*` -> response (`t.HistoryEntry`: timestamps, kind, request, response) -> renderer DOM update. Perform history is renderer-side and transient (per open tab); `db.json` stores only request records.

## Seams

| Seam | What varies | Adapters |
|------|-----------|----------|
| Plugin module (`main/database/`) | Request kind | 10 plugin files |
| Request UI (`renderer/plugins/<kind>/viewer.ts`) | Display format | 10 viewer modules |
| IPC surface (`global.d.ts` `Api`) | main ↔ renderer contract | `window.api` (preload) |
| Plugin registry (`renderer/plugins/`) | Kind-specific sidebar/menu metadata | 10 plugin files + `index.ts` registry |
| Plan parsers (`main/database/sql_plan.ts`) | Per-backend EXPLAIN text format | one parser per SQL backend -> unified `SQLPlan` tree (`shared/types/sql.ts`); unparseable output falls back to raw text (`SQLExplain.plan: null`) |
| Plan diagram (`renderer/plugins/sql/plan.ts`) | `SQLPlan` tree | top-down SVG (pan/zoom, click detail panel); consumes the unified format only, never backend-specific text |

The SQL explain flow: `SQL.Explain` IPC returns one `SQLExplain = {raw, plan}` per request (EXPLAIN ANALYZE actually executes the query on postgres/mysql/redis, so it must not run twice); the sql viewer's "Plan" tab draws `plan` via the diagram component, "Plan (raw)" shows `raw` verbatim.

## Testing Strategy

- **Backend**: Unit tests per plugin (`main/database/*_test.ts`), plus `main/api.test.ts` and `main/db.test.ts` (`bun run test`)
- **Frontend**: Component tests (`renderer/plugins/*/viewer.test.ts`, `renderer/plugins/cache.test.ts`, `renderer/components/*`, `renderer/lib/*`), draft behavior (`renderer/drafts.test.ts`, `renderer/drafts.palette.test.ts`) (`bun run test`)
- **Go wasm engine**: Go tests of `internal/redissql/wasm` via `bun run test:go`, part of `bun run test` (runs under `GOOS=js GOARCH=wasm` via go's wasm exec wrapper; skipped when go is absent)
- **Integration**: per-backend files under `main/integration/` via `bun run test:integration` (`INTEGRATION=1`)
- **E2E**: Playwright (`renderer/e2e/`) via `bun run test:e2e` (builds first). The `launch.ts` fixture seeds a test-scoped database before launching Electron with an isolated profile, avoiding races with debounced writes from a previous test.

Tests cross at the interface, not past it.

## Adding New Plugins

1. `shared/types.ts`: add a `Kind` value and a `KindTypes` row (the `response` field only for performable kinds); `RequestData`, `HistoryEntry` and the db envelope derive from the table.
2. `main/database/<kind>.ts`: implement `send` + `EmptyRequest`, add a unit test.
3. `main/api.ts`: add a case in `emptyRequestForKind`, dispatch in `Perform` (performable kinds) or a dedicated sub-API (source kinds).
4. `main.ts` + `preload.ts` + `global.d.ts`: expose new channels through the typed IPC surface.
5. `renderer/plugins/<kind>/viewer.ts`: UI factory.
6. `renderer/plugins/<kind>/index.ts`: `{kind, frame, root, viewers}` (root returns the invisible `RootItem` carrying the kind badge; `viewers` may be empty) plus optional `menuEntries` / `tabModifiers` hooks; register the plugin in `renderer/plugins/index.ts` (kind badge, context-menu entries, source listings, pane factories and viewer panes then come from the registry - no further `switch (kind)` edits). Source listings give the root `children` serving `Item` nodes from a kind-private `createSourceCache`; sidebar projection, virtual keys, placeholders and click resolution come from the facade (`renderer/plugins/source.ts`).

## Architecture Decisions (ADRs)

- **Plugin per request type**: Each request kind is a separate backend module (`main/database/`) and a separate frontend plugin directory (`renderer/plugins/<kind>/`, `index.ts` + `viewer.ts`). Adding a new kind touches both sides plus the typed IPC surface.
- **Perform results are renderer-side, transient**: `Perform` returns the shared `t.HistoryEntry` (real Date timestamps, kind tag, request, response) over IPC; there is no history persistence in `db.json` and no `createResponse` step. Each open tab keeps its own history list; closing it drops the history.
- **Source kinds are queried on demand**: SQLSource/HTTPSource/MCP have dedicated IPC endpoints instead of `Perform`; listings are cached client-side through a generic `createSourceCache` engine in `renderer/plugins/cache.ts`, one private cache (or three, for MCP's tools/prompts/resources) per source kind. The sidebar never sees the caches: it consumes the `renderer/plugins/source.ts` facade over each kind's `root(id): Item` tree, materialized lazily along expanded paths.
- **Backend connections are pooled process-wide**: `main/database/connection_pool.ts` provides a `createClientPool` engine (generic over the client and key types) that caches clients by connection config, dedupes concurrent connects and closes clients idle for more than 5 minutes (`DEFAULT_TTL`); broken connections evict themselves (death events and per-operation errors), so the next request reconnects. `main/database/mcp.ts` keys it by the canonical MCP connection config (`connectionKey`: transport + command/args/env or url/headers); `redis.ts` by the normalized DSN URL; the SQL backends by DSN (postgres normalized + libpq-compat flag, sqlite plus its readonly flag). Transactional SQL batches (`sendBatch` in sql.postgres.ts / sql.mysql.ts) deliberately keep dedicated connections so concurrent batches cannot interleave inside one transaction.
- **Frontend plugin registry**: kind-specific sidebar/context-menu/command-palette data (badges, menu entries, source item rendering, staleness caching) lives in `renderer/plugins/` as an explicit registry instead of scattered `switch (kind)` statements.
- **Drafts are DB-backed, not in-memory**: a draft is an ordinary request record plus membership in the `drafts` db.json section — the marker is section membership, not a `Path` sentinel — so `Perform`, `Update` and history work unchanged and drafts survive restarts while their tab exists. The tab is the only referent: closing it deletes the record, and a renderer-side startup sweep deletes drafts left without tabs (e.g. lost layout config) through the regular `Delete` IPC.
- **Custom layout manager**: `renderer/layout/` implements panes/stacks/tabs/splitters directly instead of depending on a layout library.
- **Kind-to-wire-type table is the type SSOT**: `shared/types.ts` `KindTypes` maps every `Kind` to its request/response types; `RequestData`, `HistoryEntry`, `DraftableKind` and the db storage envelope are derived from it, so a new kind adds a table row instead of editing parallel unions. Untagged per-kind data (db sections, Create/Update payloads) is `RequestPayload`.
- **One flattened Request across the IPC Get wire**: `GetResponse.Request` is the shared flattened `Request` (`{id, path, kind, ...data}`) built once in `main/api.ts`; the renderer consumes it without reshaping, and no renderer file imports types from `main/`.
- **Typed IPC contract**: the `Api` interface in `global.d.ts` is the single seam between preload and renderer. `skipLibCheck` leaves `.d.ts` internals unchecked by both `bun check` and `tsc`, so the compile-checked binding is `preload.ts`'s `const api: Api = {...}` — its per-method annotations must mirror the declarations and are what actually gate drift.
- **LocalStorage at seam**: Extracted to `renderer/lib/localStorage.ts` for testability.

## Known Complexity

1. **`main/api.ts` dispatch**: every new kind touches `emptyRequestForKind` and `Perform` (or adds a sub-API namespace) - a deliberate, explicit switch
2. **Database migration** (`main/db.ts`): versioned `migrations` chain keyed by the file's `$version`, applied in `load()` and persisted through the mutation queue; `save()` always writes the current version
3. **10 structurally similar viewer modules** (`renderer/plugins/<kind>/viewer.ts`) - intentional separation of the kind UIs; what they shared (frame scaffolds, layouts) is factored into `renderer/plugins/frames.ts` (`requestViewer`, `sourceViewer`, `columnFrame`, `errorBanner`)

## Vocabulary

- **Module**: Any code with interface + implementation (function, class, file)
- **Interface**: Everything a caller must know (types, invariants, error modes)
- **Seam**: Where interface lives; where behaviour can vary
- **Adapter**: Concrete thing satisfying interface at seam
- **Depth**: Leverage at interface (lots of behavior behind small surface)
