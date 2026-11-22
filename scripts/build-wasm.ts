// Builds the redissql SQL-over-redis engine as a js/wasm module for the
// electron main process:
//
//	1. copies dolthub/vitess from the module cache into build/vitess-js and
//	   shims syscall.SIGHUP -> syscall.Signal(1) (see
//	   internal/redissql/wasm/go.mod rationale),
//	2. compiles internal/redissql/wasm with GOOS=js GOARCH=wasm,
//	3. copies Go's wasm_exec.js glue next to it.
//
// Outputs (packaged via electron-builder's dist-electron/**/* glob):
//
//	dist-electron/redissql.wasm
//	dist-electron/redissql-wasm-exec.js
//
// Requires the go toolchain (skipped with a warning when absent, e.g. in CI
// without Go; the runtime loader fails with a clear message instead).
import {spawnSync} from "node:child_process";
import {chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {ensureVitessShim, run, root, wasmModuleDir} from "./redissql-wasm.ts";

const outDir = path.join(root, "dist-electron");

function main() {
  const goCheck = spawnSync("go", ["version"], {encoding: "utf8"});
  if (goCheck.error !== undefined || goCheck.status !== 0) {
    console.warn("go toolchain not found, skipping redissql.wasm build (install go or run: bun run build:wasm)");
    return;
  }

  ensureVitessShim(true);

  run("go", ["mod", "tidy"], {cwd: wasmModuleDir, env: {...process.env, GOFLAGS: "-mod=mod"}});
  mkdirSync(outDir, {recursive: true});
  run("go", ["build", "-ldflags", "-s -w", "-o", path.join(outDir, "redissql.wasm"), "."], {
    cwd: wasmModuleDir,
    env: {...process.env, GOOS: "js", GOARCH: "wasm"},
  });

  const goroot = run("go", ["env", "GOROOT"], {cwd: wasmModuleDir}).trim();
  const wasmExec = path.join(goroot, "lib", "wasm", "wasm_exec.js");
  if (!existsSync(wasmExec)) {
    throw new Error(`wasm_exec.js not found at ${wasmExec}`);
  }
  const wasmExecOut = path.join(outDir, "redissql-wasm-exec.js");
  // Previous builds may have inherited the Go module cache's read-only mode.
  if (existsSync(wasmExecOut)) {
    chmodSync(wasmExecOut, 0o644);
  }
  writeFileSync(wasmExecOut, readFileSync(wasmExec));

  console.log("redissql.wasm built");
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
