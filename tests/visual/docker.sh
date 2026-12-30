#!/bin/sh
# Runs the screenshot tests in the Playwright image. Needs Docker.
#   pnpm test:visual                       compare
#   pnpm test:visual --update-snapshots    accept the new pictures
# Set BASE_URL to compare a deployed address, such as the preview.
set -eu
cd "$(dirname "$0")/../.."

docker build --platform linux/amd64 --tag lewelling-visual --file tests/visual/Dockerfile tests/visual
mkdir -p tests/visual/__screenshots__ test-results

# The source is copied, because the installed packages differ between systems.
docker run --rm --platform linux/amd64 --ipc=host \
  ${BASE_URL:+--env "BASE_URL=$BASE_URL"} \
  --volume "$PWD:/source:ro" \
  --volume "$PWD/tests/visual/__screenshots__:/screenshots" \
  --volume "$PWD/test-results:/results" \
  lewelling-visual sh -c '
    set -eu
    mkdir /work && cd /source
    tar --exclude=./node_modules --exclude=./dist --exclude=./.astro --exclude=./.git \
      --exclude=./test-results --exclude="./.env*" -cf - . | tar -xf - -C /work
    cd /work
    pnpm install --frozen-lockfile
    status=0
    pnpm exec playwright test --project=visual "$@" || status=$?
    if [ -d tests/visual/__screenshots__ ]; then cp -r tests/visual/__screenshots__/. /screenshots/; fi
    if [ -d test-results ]; then cp -r test-results/. /results/; fi
    exit $status
  ' sh "$@"
