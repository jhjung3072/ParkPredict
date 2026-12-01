import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants } from "node:os";
import { loadEnvFile } from "node:process";

const task = process.argv[2];
const linking = task === "linkSeoulParking" || task === "linkTsParking";
const apply = linking && process.argv.length === 4 && process.argv[3] === "--apply";
if ((!apply && process.argv.length !== 3) || !["bootRun", "build", "test", "importParking", "linkSeoulParking", "linkTsParking"].includes(task)) {
  console.error("Usage: node scripts/gradle.mjs <bootRun|build|test|importParking|linkSeoulParking|linkTsParking> [--apply]");
  process.exit(1);
}

const windows = process.platform === "win32";
const command = windows ? (process.env.ComSpec || "cmd.exe") : "/bin/sh";
const wrapper = windows ? ["/d", "/c", "gradlew.bat"] : ["./gradlew"];
const development = task === "bootRun";
const importing = task === "importParking";
if (development || importing || linking) {
  try {
    loadEnvFile(new URL("../.env", import.meta.url));
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("프로젝트 루트의 .env 파일을 읽을 수 없습니다.");
      process.exit(1);
    }
  }
}
if (development) {
  const missing = ["POSTGRES_PASSWORD", "REDIS_PASSWORD"].filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    console.error(`필수 환경변수 ${missing.join(", ")}를 설정하세요. 루트의 .env.example을 참고하세요.`);
    process.exit(1);
  }
  const profiles = ["local"];
  if (process.env.PARKPREDICT_MONITORING_ENABLED === "true") profiles.push("monitoring");
  if (process.env.PARKPREDICT_SENTRY_ENABLED === "true" && process.env.SENTRY_API_DSN?.trim()) {
    profiles.push("sentry");
    const commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout?.trim() || "local";
    process.env.SENTRY_RELEASE ??= `parkpredict-api@${commit}+${randomUUID()}`;
  }
  process.env.SPRING_PROFILES_ACTIVE = profiles.join(",");
}

// 개발 JVM을 이 명령의 프로세스 트리 안에서 실행한다.
const options = development || importing || linking ? ["--no-daemon"] : [];
const gradle = spawn(command, [...wrapper, ...options, task, ...(apply ? ["--args=--apply"] : [])], {
  cwd: new URL("../apps/api/", import.meta.url),
  stdio: "inherit",
});

// The terminal sends Ctrl+C to Gradle too. Wait for it to finish cancelling.
process.on("SIGINT", () => {});
if (!windows) {
  process.on("SIGTERM", () => gradle.kill("SIGTERM"));
}

gradle.on("error", (error) => {
  console.error(`Could not run Gradle: ${error.message}`);
  process.exitCode = 1;
});
gradle.on("exit", (code, signal) => {
  if (development && code === 1) {
    console.error("DB 또는 Redis 연결 오류가 표시되면 pnpm infra:up과 pnpm infra:check를 실행하세요.");
  }
  process.exitCode = code ?? 128 + constants.signals[signal];
});
