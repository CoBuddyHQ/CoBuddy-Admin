#!/bin/sh
set -e

echo "================================================="
echo " CoBuddy Admin Backend — Container Starting      "
echo " Environment: ${NODE_ENV:-development}           "
echo "================================================="

echo "[1/3] Waiting for PostgreSQL database connection..."
node -e '
const net = require("net");
let dbUrl = null;
try {
  if (process.env.DATABASE_URL) {
    dbUrl = new URL(process.env.DATABASE_URL);
  }
} catch {}
const host = process.env.POSTGRES_HOST || (dbUrl && dbUrl.hostname) || "postgres";
const port = Number(process.env.POSTGRES_PORT || (dbUrl && dbUrl.port) || 5432);
let attempts = 0;
function check() {
  attempts++;
  const socket = net.createConnection({ host, port }, () => {
    console.log(`      PostgreSQL (${host}:${port}) is reachable and accepting connections!`);
    socket.end();
    process.exit(0);
  });
  socket.on("error", () => {
    if (attempts >= 45) {
      console.error(`      Timed out waiting for PostgreSQL at ${host}:${port}.`);
      process.exit(1);
    }
    setTimeout(check, 1000);
  });
}
check();
'

echo "[2/3] Applying Prisma database migrations..."
if [ -z "${DIRECT_URL:-}" ] && [ -n "${DATABASE_URL:-}" ]; then
  export DIRECT_URL="$DATABASE_URL"
fi
npx prisma migrate deploy

PORT_NUM="${PORT:-4000}"
echo "[3/3] Starting CoBuddy Admin Backend on port ${PORT_NUM}..."
exec node dist/src/main.js
