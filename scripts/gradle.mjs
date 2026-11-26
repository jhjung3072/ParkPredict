import { spawn } from "node:child_process";
import { constants } from "node:os";

const task = process.argv[2];
if (process.argv.length !== 3 || !["bootRun", "build", "test"].includes(task)) {
  console.error("Usage: node scripts/gradle.mjs <bootRun|build|test>");
  process.exit(1);
}

const windows = process.platform === "win32";
const command = windows ? (process.env.ComSpec || "cmd.exe") : "/bin/sh";
const wrapper = windows ? ["/d", "/c", "gradlew.bat"] : ["./gradlew"];
// Keep the development JVM in this invocation's process tree.
const options = task === "bootRun" ? ["--no-daemon"] : [];
const gradle = spawn(command, [...wrapper, ...options, task], {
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
  process.exitCode = code ?? 128 + constants.signals[signal];
});
