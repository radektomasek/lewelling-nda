# listmonk and the tunnel to it, for the one machine on Fly.io. Built from infra/,
# after "node infra/listmonk/build.mjs": see docs/runbook.md.
FROM cloudflare/cloudflared:2026.12.2@sha256:1984c699f48667554b8249e4f4953bf3d217ec20a9f6974a3770fb79712087e4 AS tunnel

# The version tested locally: infra/local/compose.yml.
FROM listmonk/listmonk:v6.2.0@sha256:f535d59e14991337a9f2d570273685378ae86b0d7698c3e00da444e3bc205286 AS listmonk

# For psql, which applies the settings. No database runs here.
FROM postgres:17.12-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325
# A user for each, so that neither can read the other's secrets.
RUN adduser -S -D -H -s /sbin/nologin listmonk && adduser -S -D -H -s /sbin/nologin tunnel
COPY --from=tunnel /usr/local/bin/cloudflared /usr/local/bin/cloudflared
COPY --from=listmonk /listmonk/listmonk /app/listmonk
COPY listmonk/config.toml listmonk/settings.json /app/
COPY listmonk/dist/static /app/static
COPY listmonk/i18n /app/i18n
COPY fly/live.json fly/prepare.sql fly/tunnel.yml /app/
COPY --chmod=755 fly/start.sh /app/start.sh
COPY --chmod=755 fly/twofa-off.sh /usr/local/bin/twofa-off
WORKDIR /app
STOPSIGNAL SIGTERM
ENTRYPOINT []
CMD ["/app/start.sh"]
