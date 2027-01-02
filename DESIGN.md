---
name: apiary
description: Proof, a compact dark desktop workbench for API requests. A single accent, stable geometry and aligned type markers keep controls, focus and data easy to distinguish.
colors:
  bg: "#0e1013"
  bg2: "#191c21"
  pane: "#13161a"
  ink: "#f2f4f8"
  faint: "#a8b0bc"
  hair: "#343941"
  accent: "#86baff"
  accent-ink: "#09111c"
  ok: "#84dbb0"
  warn: "#f4bd86"
  err: "#ff918b"
  result: "#84dbb0"
  sel: "#2a3749"
  green: "#84dbb0"
  type: "#c3aff5"
  on-fill: "#ffffff"
  primary: "{colors.accent}"
  method-get: "{colors.green}"
  method-post: "{colors.accent}"
  method-put: "{colors.warn}"
  method-delete: "{colors.err}"
  method-patch: "{colors.type}"
  method-head: "{colors.ok}"
  method-options: "{colors.result}"
  method-other: "{colors.faint}"
  kind-http: "{colors.ok}"
  kind-http-source: "{colors.ok}"
  kind-sql: "{colors.accent}"
  kind-sql-source: "{colors.accent}"
  kind-grpc: "{colors.type}"
  kind-jq: "{colors.warn}"
  kind-redis: "{colors.err}"
  kind-md: "{colors.accent}"
  kind-diff: "{colors.ok}"
  kind-mcp: "{colors.type}"
typography:
  display-lg:
    fontFamily: Inter, Helvetica Neue, system-ui, sans-serif
    fontSize: 2em
    fontWeight: "700"
    lineHeight: 1.2
  body-md:
    fontFamily: Inter, Helvetica Neue, system-ui, sans-serif
    fontSize: 13px
    fontWeight: "400"
    lineHeight: 1.45
  body-sm:
    fontFamily: Inter, Helvetica Neue, system-ui, sans-serif
    fontSize: 12px
    fontWeight: "400"
    lineHeight: 1.45
  label-sm:
    fontFamily: JetBrains Mono, Fira Code, ui-monospace, monospace
    fontSize: 12px
    fontWeight: "700"
  caption:
    fontFamily: Inter, Helvetica Neue, system-ui, sans-serif
    fontSize: 11px
    fontWeight: "400"
  code:
    fontFamily: JetBrains Mono, Fira Code, ui-monospace, monospace
    fontSize: 12px
    fontWeight: "400"
    lineHeight: 1.5
rounded:
  square: 0px
  sm: 2px
  lg: 5px
  circle: 9999px
spacing:
  xxs: 2px
  xs: 4px
  sm: 8px
  md: 0.5em
  lg: 1em
  splitter: 6px
  sidebar: 260px
  sidebar-collapsed: 3em
components:
  button:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
    typography: "{typography.body-md}"
  button-hover:
    backgroundColor: "{colors.sel}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    padding: "4px 10px"
  input:
    backgroundColor: "{colors.bg2}"
    textColor: "{colors.ink}"
    padding: "4px 8px"
    typography: "{typography.body-md}"
  input-placeholder:
    textColor: "{colors.faint}"
  input-error:
    backgroundColor: "color-mix(in srgb, {colors.err} 10%, transparent)"
  input-success:
    backgroundColor: "color-mix(in srgb, {colors.green} 10%, transparent)"
  select-popup:
    backgroundColor: "{colors.pane}"
    rounded: "{rounded.square}"
    padding: 0px
  select-option:
    rounded: "{rounded.square}"
    padding: "4px 8px"
  select-option-highlighted:
    backgroundColor: "{colors.sel}"
  select-option-disabled:
    textColor: "{colors.faint}"
  tag-success:
    textColor: "{colors.green}"
  tag-info:
    textColor: "{colors.accent}"
  tag-warning:
    textColor: "{colors.warn}"
  tag-error:
    textColor: "{colors.err}"
  chip-method-get:
    backgroundColor: "color-mix(in srgb, {colors.method-get} 25%, transparent)"
    textColor: "{colors.method-get}"
  chip-method-post:
    backgroundColor: "color-mix(in srgb, {colors.method-post} 25%, transparent)"
    textColor: "{colors.method-post}"
  chip-method-put:
    backgroundColor: "color-mix(in srgb, {colors.method-put} 25%, transparent)"
    textColor: "{colors.method-put}"
  chip-method-delete:
    backgroundColor: "color-mix(in srgb, {colors.method-delete} 25%, transparent)"
    textColor: "{colors.method-delete}"
  chip-method-patch:
    backgroundColor: "color-mix(in srgb, {colors.method-patch} 25%, transparent)"
    textColor: "{colors.method-patch}"
  chip-method-head:
    backgroundColor: "color-mix(in srgb, {colors.method-head} 25%, transparent)"
    textColor: "{colors.method-head}"
  chip-method-options:
    backgroundColor: "color-mix(in srgb, {colors.method-options} 25%, transparent)"
    textColor: "{colors.method-options}"
  chip-method-other:
    backgroundColor: "color-mix(in srgb, {colors.method-other} 25%, transparent)"
    textColor: "{colors.method-other}"
  kind-badge:
    typography: "{typography.label-sm}"
    rounded: "{rounded.square}"
    padding: 0px
  request-label:
    textColor: "{colors.ink}"
  empty-label:
    textColor: "{colors.faint}"
  dropdown-menu:
    backgroundColor: "{colors.pane}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
    padding: 0px
  combobox-popup:
    backgroundColor: "{colors.pane}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
    padding: 0px
  combobox-option-highlighted:
    backgroundColor: "{colors.sel}"
  combobox-option-disabled:
    textColor: "{colors.faint}"
  modal-dialog:
    backgroundColor: "{colors.pane}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  palette-dialog:
    backgroundColor: "{colors.pane}"
    padding: 0px
    rounded: "{rounded.lg}"
  palette-input:
    backgroundColor: transparent
    textColor: "{colors.ink}"
  table-row-even:
    backgroundColor: "{colors.bg2}"
  table-row-odd:
    backgroundColor: "{colors.bg}"
  hairline:
    size: "1px"
    backgroundColor: "{colors.hair}"
  schema-node-header:
    textColor: "{colors.on-fill}"
  scrollbar:
    width: 12px
    height: 12px
  scrollbar-thumb:
    backgroundColor: "{colors.hair}"
    rounded: 6px
  scrollbar-thumb-hover:
    backgroundColor: "{colors.faint}"
  splitter:
    height: "{spacing.splitter}"
  splitter-hover:
    backgroundColor: "{colors.accent}"
  pane-content:
    backgroundColor: "{colors.bg}"
  dock-tab-focused:
    backgroundColor: "{colors.sel}"
    textColor: "{colors.ink}"
  palette-option-hover:
    backgroundColor: "{colors.sel}"
  palette-option-selected:
    backgroundColor: "{colors.sel}"
  palette-hint:
    textColor: "{colors.faint}"
  palette-footer:
    backgroundColor: "{colors.bg2}"
  label-secondary:
    textColor: "{colors.faint}"
  sort-arrow-active:
    textColor: "{colors.accent}"
  sort-arrow-inactive:
    textColor: "{colors.faint}"
  kind-badge-http:
    textColor: "{colors.kind-http}"
  kind-badge-http-source:
    textColor: "{colors.kind-http-source}"
  kind-badge-sql:
    textColor: "{colors.kind-sql}"
  kind-badge-sql-source:
    textColor: "{colors.kind-sql-source}"
  kind-badge-grpc:
    textColor: "{colors.kind-grpc}"
  kind-badge-jq:
    textColor: "{colors.kind-jq}"
  kind-badge-redis:
    textColor: "{colors.kind-redis}"
  kind-badge-md:
    textColor: "{colors.kind-md}"
  kind-badge-diff:
    textColor: "{colors.kind-diff}"
  kind-badge-mcp:
    textColor: "{colors.kind-mcp}"
---

# apiary - Design System

## Overview

Proof is a dark desktop workbench for writing requests and inspecting results.
Give the editor and the data most of the window. Keep it obvious which document
is active, which fields can change, what will run and where the result will go.

- **Preserve the workflow.** Check the live viewer, its commands, shortcuts and
  saved state before changing it. A mockup can omit a working feature. Keep it
  reachable and ask before removing it.
- **Give equivalent objects the same treatment.** A protocol change should
  leave the explorer, tabs, toolbar order, shortcuts and status placement
  familiar. Fix recurring problems in the shared component.
- **Make each label and action earn its space.** A tab already names its
  document. Skip repeated titles, decorative branding, obvious section labels,
  redundant counts and manual controls for automatic work. Keep explicit
  actions for choices with consequences, such as keeping a draft.

## Colors

The front matter describes the default dark palette. Use the CSS variables in
`index.html` through `css` and `css.raw` in `renderer/lib/styles.ts`. Keep
plugin kind markers, HTTP method colors and status colors consistent across
surfaces. Update the tokens here when the shared defaults change.

- Use `bg` for the working area, `bg2` for strips and `pane` for raised
  controls. Keep text readable in inactive tabs and secondary labels. Make
  hover, selection, keyboard focus and disabled states distinguishable.
- Use one accent for the main action, focus, active underlines and sorting.
  Derive selection from a light accent tint over the background. When the
  accent changes, shift the undertone of the grays with it and preserve the
  contrast between layers.
- Keep semantic colors local to the relevant text, symbol or changed data.
  Pair color with a readable type, status, checkmark or diff sign. Avoid
  glaring fills, arbitrary stripes and decorative charts.

## Typography

Use compact sans-serif UI text around 13px and monospace for code, identifiers,
type markers and shortcuts. Keep labels and extensions bold enough to read at
a glance. Test glyphs at actual display size. Use simple outlines with
legible strokes. If a symbol needs a legend, use a short text label.

## Layout

- Keep navigation on the left and each dock group's document tabs at its top.
  Give documents equal-width tabs in a single row. Keep the distinguishing
  part of the name visible and expose the full path. Show jump arrows only
  at edges with more tabs. An empty group needs no tab strip.
- Keep document order independent of the tree. Support moving and splitting
  tabs through the dock. Mark the insertion point or destination pane during
  a drag. Tab actions belong to the tab, tree actions to the tree.
- Put the request bar above both panes. Place method, service or database
  before the flexible address or source field and the primary action at the
  end. Fit small pickers to their values. Keep predefined fields readable
  when disabled. Preserve input and tab order when switching a method.
- Default to request and response side by side where applicable. Let the
  panes share a divider. Keep spacing proportional to the contents of a row,
  with enough room for labels and hit targets. Give the tree, tab strip,
  editors and results their own scrolling. Keep the window itself stationary.

## Elevation & Depth

Use a change of surface color or one shared hairline to separate areas.
Avoid stacking gaps, outlines and shadows around every block. Let controls
form their toolbar edge to edge. Reserve shadows for floating surfaces.
Keep resize and click targets generous without widening the visible line
or letting hit areas escape their scroll container.

## Shapes

Use square, full-width highlights for tree and menu rows. Keep document
and inner tabs horizontal, with a bottom accent line for the active tab.
Keep the dock in `renderer/layout/styles.ts` and inner `NTabs` in
`renderer/components/layout.ts` visually consistent. Inner tabs fit their
labels. Use small corner radii on standalone controls and dialogs. Keep
adjacent fields and buttons flush at their shared edges.

## Components

### Explorer and open palette

- Choose a consistent marker scheme for peer requests. Use aligned leading
  labels or bold extensions next to names. A saved HTTP request is `HTTP`.
  Its method belongs on the request bar. A discovered endpoint can use
  `GET` or `POST` to distinguish identical paths.
- Make hierarchy visible with compact, consistent indentation. A folder icon
  can show open and closed states by itself. A source can open as a document,
  so give expansion its own chevron. For groups such as Tables or Tools,
  combine a chevron with one identifying icon. Expand groups in place and
  show plain child names. Leave empty groups visible, muted and inert.
- Highlight only the current row. A lighter hover must leave labels in place.
  Keep frequent actions in a compact toolbar above the tree. Put infrequent
  actions in the context menu.
- Offer openable items in search. Align source type, optional child marker,
  name and path in stable columns. Use a slash for a source marker such as
  `SQL/` wherever its role would otherwise be ambiguous. A path resolves
  duplicate names without repeating the type at the far edge.

### Commands and settings

- Anchor the palette input near the top of the window. Join it to the results
  without an inset frame, repeated title or close button. Keep it stationary
  as results shrink. Highlight the full row with or without a scrollbar.
- Show shortcuts beside commands and navigation keys in the footer. Keep
  any optional shortcut bar quiet and responsive to the focused pane.
  Make keyboard focus visible, including on icon buttons.
- Keep related actions together. For example, put named requests and drafts
  in one creation list with a clear draft prefix. Use a separate action for
  folders. Use a single Settings tab for persistent preferences.
- Use a checkbox for visibility, a segmented toggle for two named choices
  and a select for longer lists. Style checkboxes, selects and editable
  comboboxes consistently. Menu rows sit flush with the popup edge. Show
  hover or keyboard focus with a tint and the current value with a checkmark.

### Editors, results and feedback

- Add inner tabs for distinct views. Keep simple input/output pairs direct.
  Keep a JSON filter close to the data it filters. Move occasional details
  such as timing or documentation into a secondary view.
- Use compact icon buttons for familiar local actions. Give each an accessible
  name and short tooltip. A mode toggle should visibly change state. Overlay
  copy or clear actions without displacing text, statistics or controls.
- Keep connection forms centered and editable while status updates below
  the fields. Distinguish an empty listing from loading or failure. A custom
  address may be valid even when it matches no saved source. Keep errors
  selectable for copying and retry close to the failure.
- Keep empty states quiet. Offer a useful next action in an empty workspace.
  An unsent request needs no second Send prompt in the response area.
- Size table columns to their content and allow wide results to scroll within
  the pane. Reserve space for sort direction and priority away from the type
  label. Sorting or changing a filter must leave column widths stable.

## Do's and Don'ts

### Visual review checklist

- Compare changes at the same window size with the same data, selected item
  and active tabs. Check shared changes in multiple request kinds.
- Exercise deep folders, duplicate names, long paths, empty groups, many
  tabs, narrow splits, wide tables and both short and scrolling palettes.
- Check keyboard navigation, hover and selection together. Watch for moving
  labels, clipped controls, layout jumps, lost focus and page scrollbars.
- Confirm the existing commands, draft lifecycle, autosave, error recovery
  and dock behavior still work. Keep unsupported actions out of the UI.
