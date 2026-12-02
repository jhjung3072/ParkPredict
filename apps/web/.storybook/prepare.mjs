import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const folder = new URL("generated/", import.meta.url);
mkdirSync(folder, { recursive: true });
const worker = readFileSync(require.resolve("msw/mockServiceWorker.js"));
const target = new URL("mockServiceWorker.js", folder);
if (!existsSync(target) || !readFileSync(target).equals(worker)) {
  const temporary = new URL(`worker-${process.pid}.tmp`, folder);
  try {
    writeFileSync(temporary, worker);
    renameSync(temporary, target);
  } finally {
    rmSync(temporary, { force: true });
  }
}
