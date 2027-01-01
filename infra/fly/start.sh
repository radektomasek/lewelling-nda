#!/bin/sh
# Starts listmonk, and only then the tunnel to it. If anything is not as it should be,
# this stops before the tunnel, so nobody can reach a listmonk that is half set up.
set -eu

fail() {
  echo "start: $1" >&2
  exit 1
}

for name in DATABASE_URL TUNNEL_TOKEN ACCESS_TEAM ACCESS_ADMIN_AUD ACCESS_SIGNUP_AUD; do
  eval "value=\${$name:-}"
  [ -n "$value" ] || fail "$name is missing"
done

# --- The database ---

# postgres://user:password@host:port/database?options, where %2F stands for a slash.
decode() {
  printf '%b' "$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/%\([0-9A-Fa-f][0-9A-Fa-f]\)/\\x\1/g')"
}
rest=${DATABASE_URL#*://}
login=${rest%@*}
place=${rest##*@}
address=${place%%/*}
database=${place#*/}
PGUSER=$(decode "${login%%:*}")
PGPASSWORD=$(decode "${login#*:}")
PGHOST=${address%%:*}
PGPORT=${address##*:}
[ "$PGPORT" != "$address" ] || PGPORT=5432
PGDATABASE=$(decode "${database%%\?*}")
# listmonk builds its connection text without quotes.
case $PGPASSWORD in *[[:space:]\'\\]*) fail "the database password has a character listmonk cannot use" ;; esac
# Never without encryption, except in a test.
PGSSLMODE=${DB_SSL_MODE:-require}
# A paused database takes up to 25 seconds to wake.
PGCONNECT_TIMEOUT=60
export PGUSER PGPASSWORD PGHOST PGPORT PGDATABASE PGSSLMODE PGCONNECT_TIMEOUT

export LISTMONK_db__host="$PGHOST" LISTMONK_db__port="$PGPORT" LISTMONK_db__user="$PGUSER"
export LISTMONK_db__password="$PGPASSWORD" LISTMONK_db__database="$PGDATABASE"
export LISTMONK_db__ssl_mode="$PGSSLMODE"
# Only from inside this machine, so not from Fly's private network either.
export LISTMONK_app__address=127.0.0.1:9000

sql() { psql --no-psqlrc --quiet --tuples-only --no-align --set ON_ERROR_STOP=1 "$@"; }
listmonk() {
  gosu listmonk env -u TUNNEL_TOKEN -u DATABASE_URL -u PGPASSWORD \
    /app/listmonk --config /app/config.toml "$@"
}

# --- listmonk's tables, settings and list ---

# Without an admin, listmonk lets its first visitor become one.
installed=$(sql --command "SELECT to_regclass('public.settings') IS NOT NULL") || fail "no database"
if [ "$installed" != t ]; then
  [ -n "${LISTMONK_ADMIN_USER:-}" ] || fail "LISTMONK_ADMIN_USER is missing"
  [ "$(printf '%s' "${LISTMONK_ADMIN_PASSWORD:-}" | wc -c)" -ge 20 ] ||
    fail "LISTMONK_ADMIN_PASSWORD is missing, or shorter than 20 characters"
fi
listmonk --install --idempotent --yes
unset LISTMONK_ADMIN_USER LISTMONK_ADMIN_PASSWORD
listmonk --upgrade --yes
admins=$(sql --command "SELECT count(*) FROM users WHERE type = 'user' AND status = 'enabled'")
[ "$admins" -gt 0 ] || fail "listmonk has no admin"
sql --single-transaction --file /app/prepare.sql

# --- The tunnel's rules ---

for name in ACCESS_TEAM ACCESS_ADMIN_AUD ACCESS_SIGNUP_AUD; do
  eval "value=\$$name"
  case $value in *[!a-zA-Z0-9-]*) fail "$name has a character it cannot have" ;; esac
done
rules=/tmp/tunnel.yml
sed -e "s/ACCESS_TEAM/$ACCESS_TEAM/" -e "s/ACCESS_ADMIN_AUD/$ACCESS_ADMIN_AUD/" \
  -e "s/ACCESS_SIGNUP_AUD/$ACCESS_SIGNUP_AUD/" /app/tunnel.yml > "$rules"
cloudflared tunnel --config "$rules" ingress validate

# --- Both, until one of them stops. Fly.io then starts the machine again. ---

mkdir -p /uploads
chown listmonk /uploads

app='' tunnel=''
stop() {
  trap - TERM INT
  # shellcheck disable=SC2086 # Either may not be there yet.
  kill $app $tunnel 2>/dev/null || true
  wait
  exit "$1"
}
trap 'stop 0' TERM INT

(
  unset TUNNEL_TOKEN DATABASE_URL PGPASSWORD
  exec gosu listmonk /app/listmonk --config /app/config.toml --static-dir /app/static --i18n-dir /app/i18n
) &
app=$!
tries=60
until wget -q -O /dev/null http://127.0.0.1:9000/health 2>/dev/null; do
  tries=$((tries - 1))
  if [ "$tries" -eq 0 ] || ! kill -0 "$app" 2>/dev/null; then
    echo "start: listmonk did not start" >&2
    stop 1
  fi
  sleep 1
done

(
  unset DATABASE_URL PGPASSWORD LISTMONK_db__password
  # Paths are cleaned up before they are matched with the rules above.
  exec gosu tunnel cloudflared tunnel --config "$rules" --no-autoupdate \
    --metrics 127.0.0.1:20241 --disable-path-normalization=false run
) &
tunnel=$!
echo "start: listmonk and the tunnel are running"

# Not "wait -n": this shell's misses a program that has stopped already.
while kill -0 "$app" 2>/dev/null && kill -0 "$tunnel" 2>/dev/null; do
  # Waited for, so that a signal is heard at once.
  sleep 2 &
  wait $! || true
done
echo "start: one of them stopped" >&2
stop 1
