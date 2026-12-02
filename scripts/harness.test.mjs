import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkArchitecture, requiredDirectories, requiredFiles } from "./check-architecture.mjs";
import { runVerification } from "./verify.mjs";

const repository = fileURLToPath(new URL("../", import.meta.url));

function temporaryDirectory(t) {
  const parent = resolve(tmpdir());
  const directory = mkdtempSync(join(parent, "parkpredict-harness-"));
  assert.equal(dirname(directory), parent);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function fixture(t) {
  const directory = temporaryDirectory(t);
  for (const path of requiredDirectories) mkdirSync(join(directory, path), { recursive: true });
  for (const path of requiredFiles) {
    const destination = join(directory, path);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, "");
  }
  copyFileSync(join(repository, "package.json"), join(directory, "package.json"));
  copyFileSync(join(repository, "apps/web/package.json"), join(directory, "apps/web/package.json"));
  return directory;
}

function nodeStep(label, code) {
  return { label, command: process.execPath, args: ["-e", code] };
}

test("a successful command is reported as PASS with a duration", () => {
  const messages = [];
  const status = runVerification([nodeStep("success", "process.exit(0)")], { log: (line) => messages.push(line) });
  assert.equal(status, 0);
  assert.match(messages.join("\n"), /^PASS success \(\d+\.\d+s\)$/m);
});

test("one failure makes verification fail and prevents later commands from running", (t) => {
  const messages = [];
  const cwd = temporaryDirectory(t);
  const status = runVerification([
    nodeStep("success", "process.exit(0)"),
    nodeStep("failure", "process.exit(7)"),
    nodeStep("unrun", "require('node:fs').writeFileSync('ran.txt', '')"),
  ], { cwd, log: (line) => messages.push(line) });

  assert.equal(status, 1);
  assert.match(messages.join("\n"), /^FAIL failure \(\d+\.\d+s\).*exit 7$/m);
  assert.match(messages.join("\n"), /^SKIPPED unrun \(0\.00s\)/m);
  assert.doesNotMatch(messages.join("\n"), /^PASS unrun/m);
  assert.equal(existsSync(join(cwd, "ran.txt")), false);
});

test("the CLI returns a nonzero process exit code for a failed pnpm step", (t) => {
  const cwd = temporaryDirectory(t);
  mkdirSync(join(cwd, "scripts"));
  copyFileSync(join(repository, "scripts/verify.mjs"), join(cwd, "scripts/verify.mjs"));
  writeFileSync(join(cwd, "package.json"), JSON.stringify({ scripts: { "lint:web": "node -e \"process.exit(7)\"" } }));

  const result = spawnSync(process.execPath, ["scripts/verify.mjs", "web"], { cwd, encoding: "utf8" });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /^FAIL pnpm run lint:web .*exit 7$/m);
  assert.match(result.stdout, /^SKIPPED pnpm run typecheck:web/m);
  assert.match(result.stdout, /^SKIPPED pnpm run build:web/m);
});

test("a valid repository structure passes", (t) => {
  const directory = fixture(t);
  mkdirSync(join(directory, "apps/web/node_modules/.git"), { recursive: true });
  writeFileSync(join(directory, "apps/web/.env.local"), "");
  writeFileSync(join(directory, "docs/read(me).md"), "[Guide](engineering/workflow.md)");
  writeFileSync(join(directory, "docs/README.md"), "[Example](read(me).md#details)");
  assert.deepEqual(checkArchitecture(directory, {
    trackedFiles: () => [".env.example", "apps/api/src/main/resources/application-local.yml"],
  }), []);
});

test("a missing required file fails architecture verification", (t) => {
  const directory = fixture(t);
  rmSync(join(directory, "apps/api/gradlew.bat"));
  assert.deepEqual(checkArchitecture(directory, { trackedFiles: () => [] }), ["Missing file: apps/api/gradlew.bat"]);
});

test("nested Git, nested workspace lockfiles and tracked private files are detected", (t) => {
  const directory = fixture(t);
  mkdirSync(join(directory, "packages/example"), { recursive: true });
  writeFileSync(join(directory, "packages/example/.git"), "gitdir: fixture");
  writeFileSync(join(directory, "packages/example/pnpm-lock.yaml"), "");
  const trackedFiles = () => ["apps/web/.env.local", ".env", ".codex/auth.json", ".sentryclirc",
    "apps/api/src/main/resources/application-local-secrets.yml", ".portfolio-local/benchmarks/README.md"];

  assert.deepEqual(checkArchitecture(directory, { trackedFiles }), [
    "Nested Git metadata: packages/example/.git",
    "Nested workspace lockfile: packages/example/pnpm-lock.yaml",
    "Private file tracked by Git: .codex/auth.json",
    "Private file tracked by Git: .env",
    "Private file tracked by Git: .portfolio-local/benchmarks/README.md",
    "Private file tracked by Git: .sentryclirc",
    "Private file tracked by Git: apps/api/src/main/resources/application-local-secrets.yml",
    "Private file tracked by Git: apps/web/.env.local",
  ]);
});

test("missing package scripts and broken document paths are detected", (t) => {
  const directory = fixture(t);
  const scripts = { dev: "next dev", build: "next build", start: "next start", lint: "eslint ." };
  writeFileSync(join(directory, "apps/web/package.json"), JSON.stringify({ scripts }));
  writeFileSync(join(directory, "docs/extra.md"), "[`missing`](gone.md)\n~~~md\n[example](ignored.md)\n~~~\n");

  assert.deepEqual(checkArchitecture(directory, { trackedFiles: () => [] }), [
    "Broken Markdown link in docs/extra.md: gone.md",
    "Missing script in apps/web/package.json: storybook",
    "Missing script in apps/web/package.json: storybook:build",
    "Missing script in apps/web/package.json: test",
    "Missing script in apps/web/package.json: test:e2e",
    "Missing script in apps/web/package.json: test:e2e:live",
    "Missing script in apps/web/package.json: test:storybook",
    "Missing script in apps/web/package.json: typecheck",
  ]);
});

test("feature documents required by Spec Kit are detected when missing", (t) => {
  const directory = fixture(t);
  const feature = join(directory, "specs/999-fixture");
  mkdirSync(feature, { recursive: true });
  writeFileSync(join(feature, "spec.md"), "# Synthetic feature");
  assert.deepEqual(checkArchitecture(directory, { trackedFiles: () => [] }), [
    "Missing feature artifact: specs/999-fixture/plan.md",
    "Missing feature artifact: specs/999-fixture/tasks.md",
  ]);
});

test("frontend layer checks allow downward dependencies and reject upward dependencies", (t) => {
  const directory = fixture(t);
  writeFileSync(join(directory, "apps/web/src/widgets/search.tsx"), 'import { query } from "@/entities/parking";');
  writeFileSync(join(directory, "apps/web/src/entities/search.ts"), 'import { state } from "@/features/search";');
  assert.deepEqual(checkArchitecture(directory, { trackedFiles: () => [] }), [
    "Web layer imports upward: apps/web/src/entities/search.ts -> features",
  ]);
});
