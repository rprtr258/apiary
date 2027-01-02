import {getBoxToBoxArrow} from "perfect-arrows";
import * as t from "@/types.ts";
import {hashmod, requireNonNull} from "@/shared.ts";
import {m, s} from "../lib/utils.ts";
import PanZoom from "./panzoom.ts";

function range(start: number, end: number): number[] {
  if (start >= end) return [];
  return Array.from({length: end - start}, (_, i) => i + start);
}

type SchemaData = {name: string, schema: t.TableSchema}[];

function hashColor(str: string): string {
  const hue = hashmod(str, 360);
  return `color-mix(in srgb, hsl(${hue}, 48%, 60%) 24%, var(--bg2))`;
}

function getColumnConstraints(table: {name: string, schema: t.TableSchema}): Record<string, string[]> {
  const constraints = Object.fromEntries(table.schema.columns.map(col => [col.name, [] as string[]]));
  for (const constraint of table.schema.constraints) {
    for (const col of constraint.columns) {
      if (col in constraints)
        constraints[col].push(constraint.type);
    }
  }
  return constraints;
}

// shared definitions, hence defined once globally
if (document.getElementById("schema-canvas-defs") === null) {
  document.body.append(s("svg", {
    id: "schema-canvas-defs",
    width: "0",
    height: "0",
    style: {position: "absolute"},
  }, s("defs", {},
    s("marker", {
      id: "arrowhead",
      markerWidth: "10",
      markerHeight: "7",
      refX: "9",
      refY: "3.5",
      orient: "auto",
    }, s("polygon", {
      points: "0 0, 10 3.5, 0 7",
      fill: "var(--faint)",
    })))));
}


const PADDING = 5;
const ROW_HEIGHT = 20;
const CHAR_WIDTH = 8;
const CELL_PADDING = 10;
const TABLE_SPACING = 50;
const TABLE_GRID_COLS = 7;
const ARROW_PAD_END = 0;
const ARROW_BOW = 3;

function calculateColumnWidths(table: {name: string, schema: t.TableSchema}): [number, number] {
  const columns = table.schema.columns;
  const maxNameLen = Math.max(
    table.name.length / 2,
    ...columns.map(col => col.name.length + 3),
  );
  const maxTypeLen = Math.max(
    table.name.length / 2,
    ...columns.map(col => col.type.length),
  );
  return [maxNameLen * CHAR_WIDTH + CELL_PADDING, maxTypeLen * CHAR_WIDTH + CELL_PADDING];
}

function calculateTableDimensions(numRows: number, colWidths: [number, number]): {width: number, height: number} {
  const height = numRows * ROW_HEIGHT + CELL_PADDING;
  const width = colWidths.reduce((a, b) => a + b) + CELL_PADDING;
  return {width, height};
}

function calculateTablePosition(index: number, width: number, height: number): {x: number, y: number} {
  const x = (index % TABLE_GRID_COLS) * (width + TABLE_SPACING) + TABLE_SPACING;
  const y = Math.floor(index / TABLE_GRID_COLS) * (height + TABLE_SPACING) + TABLE_SPACING;
  return {x, y};
}

export default function SchemaCanvas(el: HTMLElement): {loaded: (data: SchemaData) => void, unmount(): void} {
  let draggedNode: SVGGElement | null = null;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let selectionDisabled = false;
  let tablePositions: Record<string, {x: number, y: number, width: number, height: number}> = {};
  let tableIdMap: Record<string, string> = {};
  let currentData: SchemaData | null = null;
  // Node-drag work is coalesced to one frame: listeners only record intent
  // (pure math), the rAF callback writes. Pan/zoom live in the PanZoom
  // controller; node drags read its live transform.
  const pending: {
    frame: boolean,
    move?: MouseEvent,
    dragSvgRect?: DOMRect,
  } = {
    frame: false,
  };

  const nodesGroup: SVGGElement = s("g", {id: "nodes"});
  const edgesGroup: SVGGElement = s("g", {id: "edges"});
  const mainGroup: SVGGElement = s("g", {id: "main"}, nodesGroup, edgesGroup);

  const svg = s("svg", {width: "100%", height: "100%"}, mainGroup);
  // Dot grid background + pan/zoom transform (grid pans with the content).
  const panzoom = PanZoom(svg, mainGroup, {});

  // Edge paths keyed by (source, target, columns) so node drags update the
  // existing path `d` in place instead of rebuilding every edge per frame.
  const edgePaths = new Map<string, SVGPathElement>();

  // One FK edge: resolves the referenced table/columns, then redraws the
  // arrow in place or creates the path. undefined when the edge cannot be
  // drawn (referenced table or column missing from the canvas).
  function drawEdge(
    tables: SchemaData,
    table: {name: string, schema: t.TableSchema},
    fk: t.TableSchema["foreign_keys"][number],
  ): string | undefined {
    const targetTable = tables.find(t => t.name === fk.table);
    if (targetTable === undefined) return undefined;
    const sourceColIndex = table.schema.columns.findIndex(c => c.name === fk.column);
    const targetColIndex = targetTable.schema.columns.findIndex(c => c.name === fk.to);
    if (sourceColIndex === -1 || targetColIndex === -1) return undefined;
    if (!(table.name in tableIdMap) || !(fk.table in tableIdMap)) return undefined;
    const sourcePos = tablePositions[tableIdMap[table.name]];
    const targetPos = tablePositions[tableIdMap[fk.table]];
    const [sx, sy, cx, cy, ex, ey] = getBoxToBoxArrow(
      sourcePos.x + PADDING, sourcePos.y + (sourceColIndex + 1) * ROW_HEIGHT + PADDING,
      sourcePos.width - 2 * PADDING, ROW_HEIGHT,
      targetPos.x + PADDING, targetPos.y + (targetColIndex + 1) * ROW_HEIGHT + PADDING,
      targetPos.width - 2 * PADDING, ROW_HEIGHT,
      {padEnd: ARROW_PAD_END, bow: ARROW_BOW},
    );
    const key = `${table.name}->${fk.table}->${fk.column}->${fk.to}`;
    const d = `M${sx},${sy} Q${cx},${cy} ${ex},${ey}`;
    const line = edgePaths.get(key);
    if (line !== undefined) {
      line.setAttribute("d", d);
    } else {
      const path = s("path", {
        d,
        stroke: "var(--faint)",
        fill: "none",
        "stroke-width": 2,
        "marker-end": "url(#arrowhead)",
      });
      edgePaths.set(key, path);
      edgesGroup.append(path);
    }
    return key;
  }

  function drawArrows(tables: SchemaData) {
    const seen = new Set<string>();
    for (const table of tables) {
      for (const fk of table.schema.foreign_keys) {
        const key = drawEdge(tables, table, fk);
        if (key !== undefined)
          seen.add(key);
      }
    }
    for (const [key, path] of [...edgePaths]) {
      if (!seen.has(key)) {
        path.remove();
        edgePaths.delete(key);
      }
    }
  }

  function scheduleUpdate() {
    if (pending.frame) return;
    pending.frame = true;
    requestAnimationFrame(() => {
      pending.frame = false;
      applyUpdate();
    });
  }

  function applyUpdate() {
    const move = pending.move;
    pending.move = undefined;
    if (move === undefined || draggedNode === null) return;
    if (!selectionDisabled) {
      const texts = draggedNode.querySelectorAll("text");
      for (const text of texts)
        text.style.userSelect = "none";
      selectionDisabled = true;
    }
    // mainGroup's transform is exactly translate(...) scale(...), so the
    // client->user-space conversion has a closed form; dragSvgRect is
    // cached at drag start (the svg itself does not move during a drag).
    const rect = requireNonNull(pending.dragSvgRect);
    const x = (move.clientX - rect.left - panzoom.translate[0]) / panzoom.scale - dragOffsetX;
    const y = (move.clientY - rect.top - panzoom.translate[0]) / panzoom.scale - dragOffsetY;
    draggedNode.setAttribute("transform", `translate(${x},${y})`);
    const tableId = requireNonNull(draggedNode.getAttribute("data-id"));
    tablePositions[tableId].x = x;
    tablePositions[tableId].y = y;
    if (currentData !== null) drawArrows(currentData);
  }

  svg.addEventListener("mousemove", e => {
    if (draggedNode === null) return;
    pending.move = e;
    scheduleUpdate();
  });
  svg.addEventListener("mouseup", _e => {
    if (draggedNode !== null) {
      const texts = draggedNode.querySelectorAll("text");
      for (const text of texts)
        text.style.userSelect = "";
      selectionDisabled = false;
    }
    draggedNode = null;
    pending.dragSvgRect = undefined;
  });

  nodesGroup.addEventListener("mousedown", e => {
    const target = e.target as Element;
    const node: SVGGElement | null = target.closest(".node");
    if (node === null) {
      return;
    }

    draggedNode = node;
    selectionDisabled = false;
    pending.dragSvgRect = svg.getBoundingClientRect();
    const ptX = (e.clientX - pending.dragSvgRect.left - panzoom.translate[0]) / panzoom.scale;
    const ptY = (e.clientY - pending.dragSvgRect.top - panzoom.translate[1]) / panzoom.scale;
    const transformList = node.transform.baseVal;
    let currentX = 0;
    let currentY = 0;
    if (transformList.numberOfItems > 0 && transformList.getItem(0).type === SVGTransform.SVG_TRANSFORM_TRANSLATE) {
      const translateTransform = transformList.getItem(0);
      currentX = translateTransform.matrix.e;
      currentY = translateTransform.matrix.f;
    }
    dragOffsetX = ptX - currentX;
    dragOffsetY = ptY - currentY;
    e.stopPropagation();
  });

  const resetButton = m("button", {
    style: {
      position: "absolute",
      top: "10px",
      right: "10px",
      background: "var(--bg2)",
      color: "var(--ink)",
      border: "1px solid var(--hair)",
      padding: "5px 10px",
      cursor: "pointer",
    },
    onclick: () => {
      panzoom.reset();
    },
  }, "Reset");
  el.append(svg, resetButton);

  return {
    loaded: (tables: SchemaData) => {
      currentData = tables;
      tablePositions = {};
      tableIdMap = {};
      nodesGroup.replaceChildren(...tables.entries().map(([index, table]) => {
        const tableId = `table-${index}`;
        tableIdMap[table.name] = tableId;
        const colConstraints = getColumnConstraints(table);
        const colWidths = calculateColumnWidths(table);
        const numRows = 1 + table.schema.columns.length;
        const dimensions = calculateTableDimensions(numRows, colWidths);
        const position = calculateTablePosition(index, dimensions.width, dimensions.height);
        const {width, height} = dimensions;
        const {x, y} = position;

        tablePositions[tableId] = {x, y, width, height};

        const tableText = table.name;

        const nodeBg = hashColor(table.name);
        const rect = s("rect", {
          width: width.toString(),
          height: height.toString(),
          fill: nodeBg,
          stroke: "var(--hair)",
          "stroke-width": 1,
          rx: "2",
        });

        let yPos = PADDING;
        const headerBg = s("rect", {
          x: PADDING.toString(),
          y: yPos.toString(),
          width: colWidths.reduce((a, b) => a + b).toString(),
          height: ROW_HEIGHT.toString(),
          fill: nodeBg,
        });

        const headerText = s("text", {
          x: (PADDING + colWidths.reduce((a, b) => a + b) / 2).toString(),
          y: (yPos + 15).toString(),
          fill: "var(--ink)",
          "font-family": "monospace",
          "font-size": "12px",
          "text-anchor": "middle",
        });
        headerText.textContent = tableText;

        const node = s("g", {class: "node", transform: `translate(${x},${y})`}, rect, headerBg, headerText);
        node.setAttribute("data-id", tableId);
        yPos += ROW_HEIGHT;

        for (const col of table.schema.columns) {
          const cons = colConstraints[col.name];

          const iconsMap: Record<string, string> = {
            "PRIMARY KEY": " PK",
            "UNIQUE": " UQ",
            "CHECK": " CK",
          };
          const icon = Object.entries(iconsMap).find(([key]) => cons.includes(key))?.[1] ?? "  ";

          node.appendChild(s("rect", {
            x: PADDING.toString(),
            y: yPos.toString(),
            width: colWidths.reduce((a, b) => a + b).toString(),
            height: ROW_HEIGHT.toString(),
            fill: "var(--pane)",
          }));

          const texts = [col.name + icon, col.type];
          let xPos = PADDING;
          for (const [colIdx, txt] of texts.entries()) {
            const cellText = s("text", {
              x: (xPos + colWidths[colIdx] / 2).toString(),
              y: (yPos + 15).toString(),
              fill: colIdx === 0 ? "var(--ink)" : "var(--faint)",
              "font-family": "monospace",
              "font-size": "12px",
              "text-anchor": "middle",
            });
            cellText.textContent = txt;
            node.appendChild(cellText);
            xPos += colWidths[colIdx];
          }
          yPos += ROW_HEIGHT;
        }

        const y1 = PADDING + ROW_HEIGHT;
        const y2 = PADDING + numRows * ROW_HEIGHT;
        const xPositions = [PADDING, PADDING + colWidths[0], PADDING + colWidths[0] + colWidths[1]];
        node.append(...[
          ...range(1, numRows+1).map(r => {
            const currentY = PADDING + r * ROW_HEIGHT;
            return s("line", {
              x1: PADDING,
              y1: currentY,
              x2: PADDING + colWidths.reduce((a, b) => a + b),
              y2: currentY,
              stroke: "var(--hair)",
              "stroke-width": 1,
            });
          }),
          ...xPositions.map(x => s("line", {
            x1: x,
            y1: y1,
            x2: x,
            y2: y2,
            stroke: "var(--hair)",
            "stroke-width": 1,
          })),
        ]);

        return node;
      }));

      drawArrows(tables);
    },
    unmount: () => {
      panzoom.unmount();
    },
  };
}
