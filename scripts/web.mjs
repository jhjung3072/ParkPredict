import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const task = process.argv[2];
if (!["dev", "build", "start"].includes(task)) process.exit(1);

let kakaoJsKey = process.env.KAKAO_JS_KEY;
try {
  const env = parseEnv(readFileSync(new URL("../.env", import.meta.url), "utf8"));
  if (env.PARKPREDICT_API_ORIGIN) process.env.PARKPREDICT_API_ORIGIN ??= env.PARKPREDICT_API_ORIGIN;
  kakaoJsKey = env.NEXT_PUBLIC_KAKAO_JS_KEY || kakaoJsKey || env.KAKAO_JS_KEY;
} catch (error) {
  if (error.code !== "ENOENT") {
    console.error("웹 API 설정을 읽을 수 없습니다.");
    process.exit(1);
  }
}
if (kakaoJsKey) process.env.NEXT_PUBLIC_KAKAO_JS_KEY ??= kakaoJsKey;
const win = process.platform === "win32";
const executable = win ? process.env.ComSpec || "cmd.exe" : "pnpm";
const args = ["--filter", "web", task, ...process.argv.slice(3)];
if (win && args.some((argument) => !/^[\w./:=@-]+$/.test(argument))) {
  console.error("지원되지 않는 웹 실행 인자입니다.");
  process.exit(1);
}
const result = spawnSync(executable, win ? ["/d", "/c", "pnpm", ...args] : args, { stdio: "inherit" });
process.exitCode = result.status ?? 1;
