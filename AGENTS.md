# AGENTS.md

## General Guidelines

- Never update code unrelated to the task.
- Never modify spacing, indentation, line breaks, or formatting outside specific changes.
- Only edit files and lines directly related to the task.
- Never complete additional tasks unless explicitly asked.
- Never run auto-formatting tools unless explicitly requested.
- Never change config files like `eslint.config.ts` or `tsconfig.json`.
- Never modify or patch 3rd-party dependencies, including overwriting styles or using `!important`.
- Never use `overflow: hidden`.
- Never disable linter checks unless explicitly requested.
- Never touch git (no commits, pushes, branches, etc.) unless explicitly requested by the user.
- Run `bun run ci` after any code changes to ensure linting, typechecking, and build succeed.
- Include updates to `AGENTS.md` for structural or architectural changes.
- Use context-based cancellation in backend code.
- Use structured logging in backend code.
- Maintain plugin architecture for request kinds.
- Treat redundant work as harmful, not merely wasteful. Do not dismiss duplicate computation, double-rendering, or repeated calls as "harmless because idempotent" - idempotency limits the blast radius, it does not justify leaving the redundancy. When you find redundant work, fix it at the source (the shared path every caller routes through) rather than papering over symptoms in individual callers. Redundant init runs, duplicate subscriber body executions, and "extra" calls kept "just in case" are all defects to remove, not tolerable noise.

## Commands

- **Lint and Typecheck**: `bun run ci`
- **Build Frontend**: `bun run build`
- **Build Wasm Engine**: `bun run build:wasm` (requires the go toolchain; runs automatically as part of `bun run build` when go is present; outputs to `dist-electron/redissql.wasm` + `redissql-wasm-exec.js`)
- **Build Desktop App**: `bun run dist:linux` (or `dist:mac` / `dist:win`)
- **Run Unit Tests**: `bun run test` (unit/component tests plus the Go wasm-engine tests; Go part skipped with a warning when the go toolchain is absent). Individual files need the DOM preload: `bun test --preload ./renderer/test.setup.ts main/api.test.ts` — bare `bun test <file>` fails on renderer code with "window is not defined"
- **Run Flake-Detection Tests**: `bun run test:flaky` (unit suite under a randomized wall-clock drift shim that expires time budgets mid-operation, catching load-dependent flakes deterministically; also runs as part of `bun run ci`)
- **Run Integration Tests**: `bun run test:integration`, only run when user asks explicitly
- **Run E2E Tests**: `bun run test:e2e`
- **Create Release Tag**: `git tag v0.0.0 && git push origin v0.0.0` (triggers GitHub Actions release)

## Project Overview

apiary is a cross-platform desktop application for managing various API requests using Electron backend and vanilla TypeScript frontend.

- **Tech Stack**: TypeScript, Electron, Vite, CodeMirror, JSON DB.
- **Directories**:
  - `main/`: Electron main process - `api.ts` (API facade), `db.ts` (JSON DB), `database/`: plugin implementations (HTTP, SQL, gRPC, Redis, etc.) plus `connection_pool.ts` (generic connection-pool engine, used by the MCP, Redis and SQL plugins) and `sql_plan.ts` (per-backend EXPLAIN parsers building the unified `SQLExplain`/`SQLPlan` tree, used by the SQL plugin).
    - `api.ts`: API facade
    - `db.ts`: JSON DB
    - `database/`: plugin implementations (HTTP, SQL, gRPC, Redis, etc.)
    - `redissql.ts`: SQL-over-redis engine loader
  - `renderer/`: Vanilla TypeScript UI components and logic
    - `plugins/`: frontend plugin registry (`index.ts` registry, `source.ts` source Item tree + virtual keys + listing facade, `cache.ts` source-cache engine, `frames.ts` shared viewer-frame scaffolds, one `<kind>/` directory per kind: `index.ts` registration (root item carrying the kind badge) + `viewer.ts` frame UI for pane factories/menu entries/source listings).
    - `settings.ts`: appearance preferences are stored per Electron profile. Use the shared color variables and the controls in `components/` for all plugins. Source plugins expose already loaded items to the open palette via `Item.cached`. Keep that lookup free of network calls.
    - `hooks/`: headless state hooks (`useRequest`) shared by components and plugin viewers.
  - `shared/`: Shared types and utilities (`types.ts` with the `Kind` enum, imported as `@/types.ts`).
  - `internal/redissql/wasm/`: the only Go module, building the engine for `GOOS=js GOARCH=wasm`; exposes `redissqlQuery(dsn, dbIndex, query)` and calls back into the host via `redisCall`.
  - `internal/redissql/wasm/engine/`: SQL-over-redis engine sources (tables rkey/rstring/rlist/rset/rhash/rzset backed by a redis `Client` interface). Exposed as the "redis" database in the SQL source/SQL request kinds via `main/database/sql.redis.ts`, which runs queries through the wasm engine (`main/redissql.ts`); redis tables are read-only projections (no constraints reported, writes rejected).
  - `build/vitess-js/`: generated at wasm-build time - a shimmed copy of dolthub/vitess (`syscall.SIGHUP` -> `syscall.Signal(1)`, identical value; the auth-server code using it is dead in wasm). See the rationale comment in `internal/redissql/wasm/go.mod`.

## Code Style

- **UI design**: Read [DESIGN.md](DESIGN.md) before changing the renderer. Apply shared patterns across request kinds and check existing workflows against the visual review checklist.
- **TypeScript**: Strict mode, double quotes, const over let, prefer functional style (e.g., `data.map(item => item.value)`), no frameworks, direct DOM APIs.
- **Styles**: Define styles via the `css`/`css.raw` utilities from `renderer/lib/styles.ts` instead of hardcoding them (no manual `<style>` injection, inline `style` only for dynamic values).
- **General**: Modular code, backend/frontend separation, immutable variables, pure functions where possible.
- **Comments**: Write a comment only for something non-trivial and not obvious that cannot be inferred just by looking at the source file or its tests: non-local constraints, ordering/timing requirements, external-API quirks, workarounds and the reasons behind them. Explain "why", never "what" - no narration of code that already says it (bad: `// Get indexes` above a call to `getIndexes()`). Check every clause of a comment against what the code, tests, and other comments nearby already convey, and drop every clause that restates an inferable fact - a comment must not duplicate another comment either (bad: an inline comment restating "errors are not cached" under a `plan_state.kind !== "error"` guard that the block comment above the section already covers). When in doubt, omit the comment.

### TypeScript Coding Conventions (from ESLint config)
- **Quotes**: Use double quotes (`"`) for strings, not single quotes
- **Semicolons**: Always use semicolons at the end of statements
- **Object curly spacing**: No spaces inside braces: `{key: value}` not `{ key: value }`
- **Commas**: Use trailing commas in multiline objects/arrays/interfaces
- **Interface members**: Use commas to separate interface entries (not semicolons)
- **Boolean comparisons**: For plain `boolean` values use truthiness and negation: `if (value)` not `if (value === true)`, `if (!value)` not `if (value === false)` (enforced by the type-aware `@rprtr258/no-boolean-literal-compare` ESLint rule, from `@rprtr258/eslint-rules`). Explicit comparisons (`=== true`, `=== false`) are only for narrowing union values (e.g. `boolean | undefined`, `t.RowValue | null`); the rule flags exact booleans and passes unions. Null checks stay explicit: `if (value === null)`, not `if (!value)`
- **Equality**: Use `===` and `!==` instead of `==` and `!=`
- **Array methods**: Avoid `forEach`; use `for...of` or functional methods that return values
- **Type imports**: Import types just by name (plain named imports); `import type` statements and inline `type` specifiers are lint errors

### Examples of Correct vs Incorrect Code

**Quotes:**
```typescript
// Correct
const name = "John";
// Incorrect
const name = 'John';
```

**Semicolons:**
```typescript
// Correct
const x = 1;
const y = 2;
// Incorrect
const x = 1
const y = 2
```

**Object spacing:**
```typescript
// Correct
const obj = {key: "value"};
// Incorrect
const obj = { key: "value" };
```

**Interface commas:**
```typescript
// Correct
interface User {
  name: string,
  age: number,
}
// Incorrect
interface User {
  name: string;
  age: number;
}
```

**Boolean comparisons:**
```typescript
// Correct
if (value) { /* plain boolean, handle truthy */ }
if (!value) { /* plain boolean, handle falsy */ }
if (value === null) { /* handle null, keeps null distinct from false */ }
if (value === undefined) { /* handle undefined, keeps undefined distinct from false */ }
// Correct only for union values (e.g. boolean | undefined), not plain booleans
if (unionValue === true) { /* narrow the union */ }
// Incorrect
if (value === true) { /* literal comparison on a plain boolean */ }
if (value === false) { /* literal comparison on a plain boolean */ }
```

**Array methods:**
```typescript
// Correct
const doubled = numbers.map(n => n * 2);
for (const item of items) { /* process */ }
// Incorrect
numbers.forEach(n => console.log(n));
```

## Architecture Patterns

- **Keyboard shortcuts**: Use `appKeys` or `localKeys` from `renderer/lib/keys.ts` for application and component bindings. Keep CodeMirror commands in its keymap.

- **Backend Services**: Each request kind (HTTP, SQL, etc.) has a plugin module in `main/database/` with a `send*` function and a `*EmptyRequest` constant. `main/api.ts` dispatches by kind (`emptyRequestForKind`, `Perform`).
- **Frontend Factories**: Each request kind has a `viewer.ts` factory function in its `renderer/plugins/<kind>/` directory taking `(el, show_request, on)` and returning `{loaded, push_history_entry?, performError?, unmount}`. Kind -> module dispatch lives in the plugin registry's `frame` hooks (`renderer/plugins/`), called from `panelkaFactory` in `renderer/App.ts`.
- **Frontend Plugins**: Each request kind has a `renderer/plugins/<kind>/index.ts` module registered in `renderer/plugins/index.ts` with `{kind, kindTag, frame}` (`frame` mounts the kind's `viewer.ts` UI factory into a pane) plus optional `menuEntries` / `cache` / `itemKey` / `label` / `tag` / `onOpen` hooks. Pane mounting, sidebar badges, context-menu entries, source listings and their staleness caching come from this registry.
- **Headless Hooks**: `renderer/hooks/` holds DOM-free state logic (`useRequest` transactional request state) consumed by plugin viewers; see `docs/dev/ARCHITECTURE.md`.
- **Reactivity**: Use `signal<T>()` for state, but only if it is watched by using `sub`, otherwise use mutable locals. The one exception is seeding `requestSignal` in plugin viewers (see docs/dev/ARCHITECTURE.md). Use `m()` for DOM building, no VDOM.
- **Components**: `N*` functions return DOM elements; `viewer.ts` factory functions manage state in provided container.
- **Store**: Central state management in `renderer/store.ts` with CRUD operations and backend coordination.
- **Draft requests**: drafts of performable kinds (`shared/types.ts` `DraftableKinds`) are real `db.json` records listed in the `drafts` section (title in `Path`, marker = section membership); the tab is the only referent — closing it deletes the record, saving is a `Rename` out of the section. Renderer detection goes through `store.isDraft` / `requestPreview.draft`; tab liveness keys on previews, not the tree.
- **Electron IPC**: Main process in `main.ts` handles IPC from renderer via `ipcMain.handle()`. Preload script (`preload.ts`) exposes secure API via `contextBridge.exposeInMainWorld`. Renderer communicates through `window.api`.
- **Data Flow**: User -> Signal -> Store -> IPC (window.api) -> Main Process -> Store -> DOM.
- **HTTP sources**: The source form and sidebar share the endpoint cache from `renderer/plugins/http_source/item.ts`. Check the spec through `HTTPSource.ListEndpoints`. Send the complete edited request through `HTTPSource.PerformVirtualEndpoint` so removing headers also removes credentials.

### Architecture Documentation

- **Read First**: Before making architectural changes, read `docs/dev/ARCHITECTURE.md` to understand current architecture.
- **Keep Updated**: After architectural changes, update `docs/dev/ARCHITECTURE.md` to reflect the new state.
- **Document Seams**: When extracting modules, document the seam (interface) in the architecture doc.
- **Vocabulary**: Use the terms from ARCHITECTURE.md (module, interface, seam, adapter, depth) for clear communication.

## Extensibility Rules

- **New Request Kind**:
  - Add `Kind` value and `RequestData` member in `shared/types.ts`.
  - Add plugin file in `main/database/` with `send*` function, `*EmptyRequest` constant, and unit test.
  - Add `renderer/plugins/<kind>/viewer.ts` in `renderer/` following factory pattern.
  - Add `renderer/plugins/<kind>/index.ts` (`{kind, kindTag, frame}` + optional `viewers` / `menuEntries` / `root` hooks) and register it in `renderer/plugins/index.ts`.
  - Add case in `emptyRequestForKind` + `Perform` dispatch in `main/api.ts`.
  - Add IPC handler in `main.ts`.
  - Add preload bridge in `preload.ts`.
  - Extend the `Api` interface in `global.d.ts`.

## Testing Notes

- Go tests of the redissql wasm engine (`internal/redissql/wasm`) run via `bun run test:go` (`scripts/test-go.ts`), included in `bun run test` and `bun run ci`. The root package imports `syscall/js`, so the whole module runs under `GOOS=js GOARCH=wasm` with go's node-based wasm exec wrapper; the shimmed `build/vitess-js` copy (generated by the wasm build) is required and created on demand. CI without go skips them.
- bun `mock.module` registrations are process-wide and leak across test files (e.g. `components/TableView.test.ts` mocks `api.ts` for everything loaded after it). Tests importing the api chain must register their own `mock.module` before dynamically importing the modules under test.
- Renderer tests run under happy-dom without the Electron bridge; stubbed api methods must return real `ok()`/`err()` Results (`@/result.ts`), since fetchers call `.map`/`.unwrap` on them.
- Tests must be independent: reset shared module/document state in `beforeEach`, never assert against state accumulated by other tests (e.g. clear the `#dynamic-styles` stylesheet element when testing `renderer/lib/styles.ts`).
- E2E tests use test-scoped Electron apps and temporary profiles; seed `db.json` before launch via `seedDB` rather than rewriting the database of a running app.
- Running a single renderer test file directly (`bun test <file>`) fails with "window is not defined" — happy-dom is loaded via preload; use `bun test --preload ./renderer/test.setup.ts <file>`.

## Post-Task Checks

- Run `bun run ci` for linting and typechecking.
- Run `bun run build` for full build.
- Run `bun run test` for unit tests.
- Verify new request kinds work end-to-end.

## Release Process

### Version Management
- **Version System**: In `package.json` (`"version"` field) and git tags.
- **Version Format**: Semantic versioning (e.g., `vX.Y.Z`).

### Creating a Release
1. **Version Bump**: `package.json` `"version"` must equal the release version - the release workflow's gate job fails the tag push otherwise
2. **Tag Creation**: `git tag vX.Y.Z`
3. **Push Tag**: `git push origin vX.Y.Z` (triggers GitHub Actions)
4. **Automated Build**: GitHub Actions builds for Linux, macOS, and Windows
5. **Release Creation**: Binaries attached to GitHub Release with auto-generated notes

### GitHub Actions Workflow
- **File**: `.github/workflows/release.yml`
- **Triggers**: Push to tags matching `v[0-9]+.[0-9]+.[0-9]+`, or `workflow_dispatch`
- **Build Tool**: `electron-builder` packages the Electron app
- **Platforms** (templated `artifactName` per OS in `package.json` `build` config):
  - Linux: `apiary-linux-${arch}.${ext}` (AppImage)
  - macOS: `apiary-darwin-${arch}.${ext}` (dmg)
  - Windows: `apiary-win-${arch}.${ext}` (NSIS installer)
- **Artifact Names**: Defined in `package.json` under `"build"` config
- **Homebrew Tap**: On tag push only, a `homebrew` job (runs after `release`) renders the full cask from `homebrew/apiary.rb` (`@TOKENS@` replaced with the released version and per-arch sha256s computed from the published artifacts) and pushes it wholesale to `rprtr258/homebrew-tap` as `Casks/apiary.rb`, removing the legacy `Formula/apiary.rb`. Requires the `HOMEBREW_TAP_TOKEN` secret (fine-grained PAT, Contents: read/write on the tap only).
