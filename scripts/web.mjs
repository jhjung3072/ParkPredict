import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const input = process.argv[2];
const upload = input === "sentry-build";
const task = upload ? "build" : input;
if (!["dev", "build", "start"].includes(task)) process.exit(1);

let kakaoJsKey = process.env.KAKAO_JS_KEY;
try {
  const env = parseEnv(readFileSync(new URL("../.env", import.meta.url), "utf8"));
  if (env.PARKPREDICT_API_ORIGIN) process.env.PARKPREDICT_API_ORIGIN ??= env.PARKPREDICT_API_ORIGIN;
  for (const name of ["PARKPREDICT_SENTRY_ENABLED", "NEXT_PUBLIC_SENTRY_DSN", "SENTRY_RELEASE",
    "SENTRY_ENVIRONMENT", "SENTRY_TRACES_SAMPLE_RATE", ...(upload ? ["SENTRY_ORG", "SENTRY_PROJECT", "SENTRY_URL", "SENTRY_AUTH_TOKEN"] : [])]) {
    if (env[name]) process.env[name] ??= env[name];
  }
  kakaoJsKey = env.NEXT_PUBLIC_KAKAO_JS_KEY || kakaoJsKey || env.KAKAO_JS_KEY;
} catch (error) {
  if (error.code !== "ENOENT") {
    console.error("웹 API 설정을 읽을 수 없습니다.");
    process.exit(1);
  }
}
if (kakaoJsKey) process.env.NEXT_PUBLIC_KAKAO_JS_KEY ??= kakaoJsKey;
process.env.PARKPREDICT_SENTRY_UPLOAD = upload ? "true" : "false";
if (upload && (process.env.PARKPREDICT_SENTRY_ENABLED !== "true" || !process.env.NEXT_PUBLIC_SENTRY_DSN
  || !process.env.SENTRY_ORG || !process.env.SENTRY_PROJECT || !process.env.SENTRY_AUTH_TOKEN)) {
  console.error("소스 맵 검증 빌드에는 Sentry 활성화, 웹 DSN, 조직, 프로젝트 및 업로드 권한이 필요합니다.");
  process.exit(1);
}
if (task === "build" && process.env.PARKPREDICT_SENTRY_ENABLED === "true" && !process.env.SENTRY_RELEASE) {
  const commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout?.trim() || "local";
  process.env.SENTRY_RELEASE = `parkpredict-web@${commit}+${randomUUID()}`;
}
const win = process.platform === "win32";
const executable = win ? process.env.ComSpec || "cmd.exe" : "pnpm";
const args = ["--filter", "web", task, ...process.argv.slice(3)];
if (win && args.some((argument) => !/^[\w./:=@-]+$/.test(argument))) {
  console.error("지원되지 않는 웹 실행 인자입니다.");
  process.exit(1);
}
const result = spawnSync(executable, win ? ["/d", "/c", "pnpm", ...args] : args, { stdio: "inherit" });
process.exitCode = result.status ?? 1;
