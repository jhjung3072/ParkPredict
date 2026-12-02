import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../", import.meta.url));
const webLayers = ["shared", "entities", "features", "widgets", "app"];
export const requiredDirectories = [...webLayers.map((layer) => `apps/web/src/${layer}`), "apps/api/src/main/java"];
const instructions = ["AGENTS.md", "apps/web/AGENTS.md", "apps/api/AGENTS.md"];
const constitution = ".specify/memory/constitution.md";
const trackedLocalProfile = "apps/api/src/main/resources/application-local.yml";
const localPortfolio = ".portfolio-local";
const requiredDocs = [
  "README.md", "docs/README.md", "docs/architecture/overview.md",
  "docs/engineering/harness.md", "docs/engineering/workflow.md", "docs/engineering/quality-gates.md", "docs/engineering/ci.md",
  "PRODUCT.md", "DESIGN.md", "docs/design/visual-direction.md", "docs/design/design-system.md",
  "docs/design/interaction-guidelines.md", "docs/design/review-workflow.md", "docs/design/storybook.md",
  "docs/adr/0001-monorepo.md", "docs/adr/0002-modular-monolith.md", "docs/adr/0003-ai-harness.md",
];
const projectSkills = ["frontend-development", "backend-development", "code-verification", "code-review", "design-quality-review"];
const specKitSkills = ["analyze", "checklist", "clarify", "constitution", "converge", "implement", "plan", "specify", "tasks"];
const skillFiles = [...projectSkills, ...specKitSkills.map((name) => `speckit-${name}`)]
  .map((name) => `.agents/skills/${name}/SKILL.md`);
export const requiredFiles = [
  ...instructions, ...requiredDocs, ...skillFiles, constitution,
  ".editorconfig", ".gitattributes", ".gitignore", ".nvmrc", ".codex/config.toml",
  ".github/workflows/ci.yml", ".github/workflows/sentry-source-maps.yml",
  "package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml", "apps/web/package.json", "compose.yaml", ".env.example",
  "apps/web/next.config.ts", "apps/web/tsconfig.json", "apps/web/eslint.config.mjs",
  "apps/web/vitest.config.mts", "apps/web/playwright.config.ts", "apps/web/playwright.live.config.ts", "apps/web/components.json",
  "apps/web/vitest.storybook.config.mts", "apps/web/.storybook/main.ts", "apps/web/.storybook/preview.tsx",
  "apps/web/tests/visual/playwright.config.mjs", "apps/web/tests/visual/catalog.spec.mjs",
  "docs/api/parking-openapi.json", "apps/web/src/shared/api/generated/parking.ts",
  "apps/api/build.gradle.kts", "apps/api/settings.gradle.kts", "apps/api/gradlew", "apps/api/gradlew.bat",
  "apps/api/gradle/wrapper/gradle-wrapper.jar", "apps/api/gradle/wrapper/gradle-wrapper.properties",
  "scripts/gradle.mjs", "scripts/verify.mjs", "scripts/check-architecture.mjs", "scripts/harness.test.mjs",
  "scripts/web.mjs", "scripts/api-contract.mjs", "scripts/storybook-visual.mjs",
  "scripts/verify-integration.mjs", "scripts/fixtures/integration.sql",
  "scripts/check-infrastructure.mjs", "scripts/check-infrastructure.sql", trackedLocalProfile,
  "apps/api/src/main/resources/db/migration/V1__enable_postgis.sql",
  ".specify/integration.json", ".specify/init-options.json", ".specify/workflows/speckit/workflow.yml",
  ".specify/scripts/powershell/markdown_sections.py",
  ...["check-prerequisites", "common", "create-new-feature", "resolve-template", "setup-plan", "setup-tasks"]
    .map((name) => `.specify/scripts/powershell/${name}.ps1`),
  ...["constitution", "spec", "plan", "tasks", "checklist"].map((name) => `.specify/templates/${name}-template.md`),
];
const requiredScripts = {
  "package.json": [
    "dev", "dev:web", "dev:api", "build", "build:web", "build:api", "test:api", "lint:web", "typecheck:web",
    "verify:web", "verify:api", "verify:architecture", "verify:fast", "verify", "verify:integration", "test:harness",
    "infra:up", "infra:down", "infra:stop", "infra:ps", "infra:logs", "infra:check", "data:import", "data:link:seoul", "data:link:ts",
    "test:web", "test:e2e", "test:e2e:live", "api:schema", "api:schema:check", "api:types", "api:types:check",
    "storybook", "storybook:build", "test:storybook", "test:visual", "test:visual:update", "test:visual:candidate", "verify:design",
  ],
  "apps/web/package.json": [
    "dev", "build", "start", "lint", "typecheck", "test", "test:e2e", "test:e2e:live",
    "storybook", "storybook:build", "test:storybook",
  ],
};
const ignoredDirectories = new Set([
  "node_modules", ".pnpm-store", ".next", "out", "build", ".gradle", "coverage", "test-results",
  "playwright-report", ".venv", "__pycache__", ".pytest_cache", ".idea", ".vscode",
]);

function checkWebDependencies(root, path, issues) {
  const source = /^apps\/web\/src\/([^/]+)\/.*\.tsx?$/.exec(path)?.[1];
  if (!webLayers.includes(source)) return;
  const sourceText = readFileSync(join(root, path), "utf8");
  for (const [, target] of sourceText.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']@\/([^/]+)\//g)) {
    if (webLayers.indexOf(target) > webLayers.indexOf(source)) {
      issues.push(`Web layer imports upward: ${path} -> ${target}`);
    }
  }
}

function* projectEntries(root, directory = "") {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    const path = directory ? `${directory}/${entry.name}` : entry.name;
    if (path === ".git" || path === "apps/api/bin" || path === localPortfolio || ignoredDirectories.has(entry.name)) continue;
    yield { path, entry };
    if (entry.isDirectory() && entry.name !== ".git") yield* projectEntries(root, path);
  }
}

function isPrivateFile(path) {
  if (path === localPortfolio || path.startsWith(`${localPortfolio}/`)) return true;
  if (path === trackedLocalProfile) return false;
  const name = basename(path).toLowerCase();
  return (name !== ".env.example" && /^\.env(?:\.|$)/.test(name))
    || name === ".sentryclirc"
    || /^application-(?:local|secret).*\.(?:yml|yaml|properties)$/.test(name)
    || /\.(?:pem|key|p12|pfx)$/.test(name)
    || (/^(?:auth\.json|credentials\.json|\.credentials\.json)$/.test(name) && /^\.(?:codex|agents)\//.test(path));
}

function* localLinks(markdown) {
  let fence;
  for (const line of markdown.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker?.[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
      continue;
    }
    if (marker) {
      fence = marker[1];
      continue;
    }
    const text = line.replace(/(`+).*?\1/g, "code");
    const definition = /^ {0,3}\[[^\]]+\]:\s*(<[^>]+>|\S+)/.exec(text);
    const inline = text.matchAll(/\[[^\]\r\n]+\]\(\s*(<[^>]+>|(?:[^\s()]|\([^\s()]*\))+)/g);
    for (const [, target] of definition ? [definition, ...inline] : inline) {
      const url = target.replace(/^<|>$/g, "");
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) continue;
      const path = url.split(/[?#]/, 1)[0];
      if (path) yield path;
    }
  }
}

function checkLinks(root, documents, issues) {
  for (const file of documents) {
    if (!statSync(join(root, file), { throwIfNoEntry: false })?.isFile()) continue;
    for (const target of localLinks(readFileSync(join(root, file), "utf8"))) {
      let path;
      try {
        path = decodeURIComponent(target);
      } catch {
        issues.push(`Invalid Markdown link in ${file}: ${target}`);
        continue;
      }
      const absolute = path.startsWith("/") ? resolve(root, `.${path}`) : resolve(root, dirname(file), path);
      const repoPath = relative(root, absolute);
      if (repoPath === ".." || repoPath.startsWith(`..${sep}`) || isAbsolute(repoPath) || !existsSync(absolute)) {
        issues.push(`Broken Markdown link in ${file}: ${target}`);
      }
    }
  }
}

function readTrackedFiles(root) {
  const options = { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
  if (execFileSync("git", ["rev-parse", "--show-prefix"], options).trim()) {
    throw new Error("Architecture verification must start at the Git repository root");
  }
  return execFileSync("git", ["ls-files", "--cached", "-z"], options).split("\0");
}

export function checkArchitecture(root = repository, { trackedFiles = readTrackedFiles } = {}) {
  const issues = [];
  for (const path of requiredDirectories) {
    if (!statSync(join(root, path), { throwIfNoEntry: false })?.isDirectory()) issues.push(`Missing directory: ${path}`);
  }
  for (const path of requiredFiles) {
    if (!statSync(join(root, path), { throwIfNoEntry: false })?.isFile()) issues.push(`Missing file: ${path}`);
  }

  for (const [file, scripts] of Object.entries(requiredScripts)) {
    try {
      const manifest = JSON.parse(readFileSync(join(root, file), "utf8"));
      for (const name of scripts) {
        const command = manifest.scripts?.[name];
        if (typeof command !== "string" || !command.trim()) issues.push(`Missing script in ${file}: ${name}`);
      }
    } catch {
      issues.push(`Unable to read a valid package manifest: ${file}`);
    }
  }

  const documents = new Set([...instructions, ...requiredDocs, constitution, ...skillFiles.slice(0, projectSkills.length)]);
  for (const { path, entry } of projectEntries(root)) {
    if (entry.name === ".git") issues.push(`Nested Git metadata: ${path}`);
    if (entry.name === "pnpm-lock.yaml" && /^(?:apps\/web|packages\/[^/]+)\//.test(path)) {
      issues.push(`Nested workspace lockfile: ${path}`);
    }
    if (entry.isFile() && /^docs\/.*\.md$/i.test(path)) documents.add(path);
    if (entry.isDirectory() && /^specs\/\d{3}-[^/]+$/.test(path)) {
      for (const file of ["spec.md", "plan.md", "tasks.md"]) {
        const featureFile = `${path}/${file}`;
        if (!statSync(join(root, featureFile), { throwIfNoEntry: false })?.isFile()) issues.push(`Missing feature artifact: ${featureFile}`);
      }
    }
    if (entry.isFile()) checkWebDependencies(root, path, issues);
  }
  checkLinks(root, documents, issues);

  try {
    for (const path of trackedFiles(root).filter(isPrivateFile)) issues.push(`Private file tracked by Git: ${path}`);
  } catch (error) {
    const reason = error.code ? `Git error (${error.code})` : error.message.split("\n")[0];
    issues.push(`Unable to verify tracked files: ${reason}`);
  }
  return [...new Set(issues)].sort();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const issues = checkArchitecture();
    for (const issue of issues) console.error(`FAIL ${issue}`);
    if (issues.length === 0) console.log("PASS Repository structure, workspace scripts, document links and Git-tracked private-file paths");
    process.exitCode = issues.length ? 1 : 0;
  } catch (error) {
    console.error(`FAIL Architecture verification could not complete: ${error.message}`);
    process.exitCode = 1;
  }
}
