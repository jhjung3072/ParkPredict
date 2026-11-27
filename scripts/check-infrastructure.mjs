import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const cwd = new URL("../", import.meta.url);
const spatialCheck = readFileSync(new URL("./check-infrastructure.sql", import.meta.url), "utf8");

function check(service, command, input) {
  const result = spawnSync("docker", ["compose", "exec", "-T", service, "sh", "-ec", command], {
    cwd,
    input,
    stdio: [input ? "pipe" : "ignore", "inherit", "inherit"],
  });
  if (result.status === 0) return true;

  console.error(`${service} 검증 실패. Docker Engine과 pnpm infra:up 실행 상태를 확인하세요.`);
  return false;
}

const postgres = check("postgres", `
  PGPASSWORD="$POSTGRES_PASSWORD" PGCONNECT_TIMEOUT=5 \\
    psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"
`, spatialCheck);
const redis = check("redis", `
  unauthenticated=$(redis-cli --raw ping 2>&1 || true)
  case "$unauthenticated" in
    *NOAUTH*) ;;
    *) echo 'Redis did not reject unauthenticated PING' >&2; exit 1 ;;
  esac
  export REDISCLI_AUTH="$REDIS_PASSWORD"
  test "$(redis-cli --raw ping)" = PONG
  redis-cli --raw info server | grep '^redis_version:'
  echo 'Authenticated Redis PING: PONG'
`);
process.exitCode = postgres && redis ? 0 : 1;
