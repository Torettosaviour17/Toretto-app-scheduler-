import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workerPath = resolve(projectRoot, "dist/server/index.js");
const manifestPath = resolve(projectRoot, "dist/.openai/hosting.json");

const [source, manifest] = await Promise.all([
  readFile(workerPath, "utf8"),
  readFile(manifestPath, "utf8"),
]);
JSON.parse(manifest);

// Cloudflare worker bundles are not Node applications. Parse the ESM without
// executing it, then verify the worker entry point statically.
const syntax = spawnSync(process.execPath, ["--check", workerPath], {encoding:"utf8"});
assert.equal(syntax.status, 0, syntax.stderr || syntax.error?.message || "Worker bundle failed Node syntax validation.");
assert.match(source, /export\\s+default\\s*\\{\\s*async\\s+fetch\\s*\\(/, "Worker bundle must export default.fetch");

console.log("Artifact is valid ESM syntax and exports default.fetch");
