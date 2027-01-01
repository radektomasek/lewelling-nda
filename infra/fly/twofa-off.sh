#!/bin/sh
# Turns off two-factor for one admin who lost their device, and signs everybody out.
# Run on the machine: docs/runbook.md, "If you lose your two-factor device".
set -eu
[ $# -eq 1 ] || { echo "Use: twofa-off <listmonk username>" >&2; exit 1; }
# Without the URL's options, which psql may not know.
changed=$(
  PGSSLMODE=${DB_SSL_MODE:-require} psql "${DATABASE_URL%%\?*}" --no-psqlrc --quiet --tuples-only \
    --no-align --set ON_ERROR_STOP=1 --set name="$1" --single-transaction <<'SQL'
UPDATE users SET twofa_type = 'none', twofa_key = NULL, updated_at = now()
WHERE username = :'name' RETURNING 'changed';
DELETE FROM sessions;
SQL
)
[ "$changed" = changed ] || { echo "There is no user called \"$1\"" >&2; exit 1; }
echo "Two-factor is off for $1. Sign in and turn it on again now."
