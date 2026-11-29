import {spawn} from "bun";
import {styleText} from "util";
import * as path from "node:path";

// Architecture-smell gate over .archlint.yaml's detector scope: fails on any
// finding (severity only labels the output). archlint's scan exits 0 even
// with findings, so the gate is computed from the JSON report. Run from the
// repo root (directly or via ci.ts). The devDep-installed CLI is spawned
// through bun by its bin entry, which works on any platform without PATH
// setup (the official archlinter/action shells out via npx and dies with
// EOVERRIDE on this repo's bun-only overrides block before archlint even
// runs).
const archlintBin = path.resolve(import.meta.dirname, "../node_modules/@archlinter/cli/bin/archlint.js");
const proc = spawn([process.execPath, archlintBin, "scan", "--json", "--quiet"], {
  cwd: ".",
  env: {...process.env},
  stdout: "pipe",
  stderr: "inherit",
  timeout: 300*1000,
});
const stdout = await new Response(proc.stdout).text();
const exitCode = await proc.exited;
if (exitCode !== 0) {
  throw new Error(`archlint scan failed with exit code ${exitCode}`);
}

type Location = {file: string, line: number};

const {smells: problems} = JSON.parse(stdout) as {
  smells: {
    type: string,
    severity: string,
    files: string[],
    locations: Location[],
    explanation: {problem: string},
  }[],
};
if (problems.length === 0) {
  console.log(styleText("greenBright", "archlint passed"));
  process.exit(0);
}

for (const smell of problems) {
  // Not every detector fills locations (file-level smells carry only files)
  const places = smell.locations.length > 0
    ? smell.locations.map(loc => `${loc.file}:${loc.line}`)
    : smell.files;
  for (const place of places)
    console.warn(`[archlint:${smell.severity.toLowerCase()}] ${place}: ${smell.explanation.problem}`);
}
console.error(styleText("red", `archlint: ${problems.length} smell(s)`));
process.exit(1);
