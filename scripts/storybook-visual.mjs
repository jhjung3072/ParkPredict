import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const web = join(root, "apps", "web");
const tests = join(web, "tests", "visual");
const work = join(root, ".portfolio-local", "storybook-visual");
const candidate = join(work, "candidate");
const approved = join(tests, "baselines");
const version = "1.65.1";
const image = `mcr.microsoft.com/playwright:v${version}-noble@sha256:766137e2d9caad4744187e53cdc89320ba6f2eb57cff097374020944b44dd0a9`;

function copyPackage(from, destination, name) {
  const manifest = createRequire(from).resolve(name + "/package.json");
  cpSync(dirname(manifest), join(destination, "node_modules", name), { recursive: true });
  return manifest;
}

function run(mode) {
  if (!["check", "candidate", "candidate-check"].includes(mode)) throw new Error("시각 검증 모드를 지정하세요.");
  if (mode !== "check" && process.env.CI) throw new Error("CI에서는 후보 생성과 미승인 후보 비교를 실행할 수 없습니다.");
  if (mode === "check") {
    const manifest = join(approved, "approved.json");
    if (!existsSync(manifest)) throw new Error("승인된 시각 기준이 없습니다. docs/design/storybook.md에서 승인 절차를 확인하세요.");
    const approval = JSON.parse(readFileSync(manifest, "utf8"));
    if (approval.image !== image || typeof approval.review !== "string" || !approval.review.trim()) {
      throw new Error("승인 근거와 고정 렌더링 환경을 approved.json에서 확인하세요.");
    }
  }
  if (mode === "candidate-check" && !existsSync(candidate)) throw new Error("pnpm test:visual:update로 검토용 후보를 생성하세요.");
  const site = join(web, "storybook-static");
  if (!existsSync(join(site, "iframe.html"))) throw new Error("pnpm storybook:build로 Storybook 정적 빌드를 생성하세요.");
  mkdirSync(work, { recursive: true });
  const stage = mkdtempSync(join(work, "run-"));
  const stageBaselines = join(stage, "baselines");
  try {
    const playwright = copyPackage(join(web, "package.json"), stage, "@playwright/test");
    if (JSON.parse(readFileSync(playwright, "utf8")).version !== version) {
      throw new Error("Playwright 패키지와 렌더링 Docker 이미지의 버전이 일치해야 합니다.");
    }
    const packageManifest = copyPackage(playwright, stage, "playwright");
    copyPackage(packageManifest, stage, "playwright-core");
    for (const file of ["playwright.config.mjs", "catalog.spec.mjs", "serve.mjs"]) {
      cpSync(join(tests, file), join(stage, file));
    }
    cpSync(site, join(stage, "site"), { recursive: true });
    if (mode !== "candidate") cpSync(mode === "check" ? approved : candidate, stageBaselines, { recursive: true });
    const userArgs = process.platform === "linux"
      ? ["--user", `${process.getuid()}:${process.getgid()}`, "--env", "HOME=/tmp"]
      : [];
    const result = spawnSync("docker", [
      "run", "--rm", "--platform", "linux/amd64", "--network", "none", "--shm-size", "1g",
      ...userArgs,
      "--mount", `type=bind,source=${stage},target=/work`, "--workdir", "/work", image,
      "node", "node_modules/@playwright/test/cli.js", "test", "--config", "playwright.config.mjs",
      "--update-snapshots=" + (mode === "candidate" ? "all" : "none"),
    ], { stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status === 0 && mode === "candidate") {
      mkdirSync(candidate, { recursive: true });
      const generated = new Set(readdirSync(stageBaselines).filter(file => file.endsWith(".png")));
      for (const file of generated) cpSync(join(stageBaselines, file), join(candidate, file));
      for (const file of readdirSync(candidate)) {
        if (file.endsWith(".png") && !generated.has(file)) rmSync(join(candidate, file));
      }
      console.info(`검토용 후보 ${generated.size}개 · ${candidate}`);
    }
    const reports = join(stage, "test-results");
    if (result.status !== 0 && existsSync(reports)) {
      const artifacts = mkdtempSync(join(work, "failure-"));
      cpSync(reports, artifacts, { recursive: true });
      console.error(`시각 회귀 결과 · ${artifacts}`);
    }
    return result.status ?? 1;
  } finally {
    if (dirname(stage) === work) rmSync(stage, { recursive: true, force: true, maxRetries: 2 });
  }
}

try {
  process.exitCode = run(process.argv[2]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
