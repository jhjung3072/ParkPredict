import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../", import.meta.url));
const webChecks = ["lint:web", "typecheck:web", "api:types:check", "test:web"];
const web = [...webChecks, "build:web"];
const api = ["build:api"];
const profiles = new Map([
  ["web", web],
  ["api", api],
  ["fast", ["verify:architecture", ...webChecks, "test:api"]],
  ["all", ["verify:architecture", ...web, ...api, "test:harness"]],
]);

function pnpmStep(script) {
  const args = ["run", script];
  const label = `pnpm ${args.join(" ")}`;
  // Route through cmd.exe so Windows can resolve both pnpm.exe and the pnpm.cmd shim.
  if (process.platform === "win32") {
    return { label, command: process.env.ComSpec || "cmd.exe", args: ["/d", "/c", "pnpm", ...args] };
  }
  return { label, command: "pnpm", args };
}

export function runVerification(steps, { cwd = repository, log = console.log } = {}) {
  let failed = false;
  const results = [];

  for (const { label, command, args } of steps) {
    if (failed) {
      results.push({ label, status: "SKIPPED", duration: 0, reason: "previous step failed" });
      continue;
    }

    log(`\n> ${label}`);
    const start = performance.now();
    const result = spawnSync(command, args, { cwd, stdio: "inherit" });
    const duration = performance.now() - start;
    failed = result.status !== 0 || Boolean(result.error);
    const reason = result.error?.message ?? (result.signal ? `signal ${result.signal}` : `exit ${result.status}`);
    results.push({ label, status: failed ? "FAIL" : "PASS", duration, reason: failed ? reason : "" });
  }

  log("\nVerification summary");
  for (const { label, status, duration, reason } of results) {
    log(`${status} ${label} (${(duration / 1000).toFixed(2)}s)${reason ? ` — ${reason}` : ""}`);
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const scripts = profiles.get(process.argv[2]);
  if (process.argv.length !== 3 || !scripts) {
    console.error("Usage: node scripts/verify.mjs <web|api|fast|all>");
    process.exitCode = 1;
  } else {
    process.exitCode = runVerification(scripts.map(pnpmStep));
  }
}
