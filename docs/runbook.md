# Runbook

Started in P5. It covers the preview site; later steps add the rest.

**This repo is public.** Never write a token, an account ID or anyone's name or
email here.

## The preview site

One Cloudflare Worker, `lewelling-preview`, serves the built pages and renders the
meeting date. It has no
domain of its own and no DNS records.

| Address | Shows |
| --- | --- |
| `https://lewelling-preview.lewelling-nda.workers.dev` | `main` |
| `https://pr-<number>-lewelling-preview.lewelling-nda.workers.dev` | a pull request |

Anyone with an address can open it. `public/_headers` tells search engines not
to index any `workers.dev` address.

`.github/workflows/preview.yml` publishes on every push to `main` and every pull
request from this repo. It waits up to 2 minutes for the address to serve that
commit, named in the `X-Commit` header, then checks the headers, redirects and
404 there, and that a browser shows a meeting date. Pull requests from forks and from Dependabot are not published, and get
no secrets.

## Set it up once

1. **The `workers.dev` subdomain** is `lewelling-nda`, set in the Cloudflare
   dashboard under Workers & Pages. It appears in public build logs, so any new
   one must leave out names and email addresses.
2. **Sign in**, in your own terminal: `pnpm exec cf auth login`.
3. **Deploy once by hand**, so that the Worker exists:
   `pnpm build && pnpm exec cf deploy --prebuilt`. Always build right before:
   the tests leave a build that reads a stand-in for the City's page.
4. **Create the token** GitHub uses. In the dashboard: Manage account > Account
   API tokens > Create token, start from scratch, Specified Workers >
   `lewelling-preview` > Editor. Add nothing else and set an expiry date. It can
   publish to this one Worker, and cannot create or delete Workers.
5. **Give it to GitHub.** Repo Settings > Environments > new environment
   `preview`, with two secrets: `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID`. Paste them into GitHub only, never into a file or a
   chat.
   Keep both in the `preview` environment only, never as repository secrets,
   which any workflow in this repo could read.
6. **Sign out** when you are done: `pnpm exec cf auth logout`.

**Who could use the token.** Anyone who can push a branch to this repo, and any
compromised package the build installs: the publish step runs their code. They
could publish anything to the preview, including what `main` shows there. Two
things limit this: the token works for this one Worker only, and it expires. If
you suspect misuse, delete the token in Cloudflare first, then look into it.

When the token expires, create a new one the same way, replace the secret and
delete the old token.

## Roll back a bad release

A rollback puts an earlier version back without building anything. Sign in
first. The lists below print your email address, so don't paste them into an
issue or pull request.

1. See what has been served, newest first. The first entry is live now. Go back
   to the newest `version_id` under it that you know was good. Right after an
   earlier rollback, the entry just under the live one is the bad release.

   ```sh
   pnpm exec cf workers deployments list --worker lewelling-preview
   ```

   `cf workers versions list` shows each version's message, which is its commit.
   Don't choose from that list alone: it also holds pull request versions that
   were never served.

2. Send all visitors to the good version:

   ```sh
   pnpm exec cf workers deployments create --worker lewelling-preview \
     --strategy percentage \
     --versions '[{"version_id":"<VERSION_ID>","percentage":100}]'
   ```

3. Check it with all the browser tests, taken from the good version's commit
   (its message in `versions list`). Commit or stash your own changes first.

   ```sh
   git fetch && git switch --detach <COMMIT>
   pnpm install --frozen-lockfile
   COMMIT=$(git rev-parse HEAD) \
     BASE_URL=https://lewelling-preview.lewelling-nda.workers.dev \
     pnpm exec playwright test --project=chromium
   git switch -
   ```

   Don't run only the `hosting` tests: they look at status, headers and, on
   the home page, that the meeting date appears. Any other fault in a page that
   answers 200 passes. If the version was published by hand, it
   has no `X-Commit` header: leave out the `COMMIT=` line.

4. Fix `main` too, by reverting the bad commit. Otherwise the next push
   publishes it again.

The bad version stays public at its own address until you delete it, as below. A
deleted version stays listed in the deployments, but cannot be rolled back to.

Rehearsed on 2026-12-29: a broken home page was published and rolled back. The
good pages were served again about 5 seconds after the command.

The check in step 3 was rehearsed on 2026-12-29 in Cloudflare's local
simulator, not on the preview itself. A good build passed. A build whose home
page was broken but answered 200 passed the `hosting` tests and failed the full
set. That was before the `hosting` tests also looked for the meeting date.

## Old versions stay public

Every publish adds a version with its own public address, and merging or closing
a pull request removes none of them. Cloudflare keeps the 100 newest however old
they are, and others for 30 days. If something should not stay public, delete
its version. A pull request has one for every push, so delete each of them.

```sh
pnpm exec cf workers versions list --worker lewelling-preview --per-page 100
pnpm exec cf workers versions delete <VERSION_ID> --worker lewelling-preview
```

The message of a version is its commit; a pull request's Commits tab lists its
own. The version's `pr-<number>` address stops working with it. Cloudflare
refuses to delete the newest upload, so if that is the one, publish something
else first.

## Check a deployed address

CI runs the P4 checks on every pull request, but against a local build. At the
preview address **only the `hosting` tests run by themselves**. These don't, so
run them by hand before calling a step done:

- the other browser tests: accessibility, cookies, fonts, placeholders, content
  policy, links, menu and layout
- Lighthouse
- the screenshots (needs Docker)

Use the commit that the address shows:

```sh
export BASE_URL=https://lewelling-preview.lewelling-nda.workers.dev
pnpm exec playwright test --project=chromium
pnpm exec lhci collect && pnpm exec lhci assert
pnpm test:visual
unset BASE_URL
```

Lighthouse skips one search-engine audit there, because the preview blocks
indexing on purpose.

## The City page

The City's site answers **403 to a request with no `User-Agent`**, and a Worker
sends none unless told to. The site sends
`User-Agent: lewellingmilwaukie.org meeting date check`, which names the site
and no person.

Checked on 2026-12-29 from a temporary Worker (deleted afterwards), running in
Portland, eight times:

| Request | Answer |
| --- | --- |
| No `User-Agent` | 403 |
| `meeting-date-check/1.0` | 200, "Next meeting is Wednesday, January 13, 2027", within 61 ms |

After publishing, the preview workflow prints that request's `X-Meeting-Date`
header in its log and job summary, and warns if it is not `city`. The job does not
fail for it.

The `X-Meeting-Date` header of the meeting date request says `city`, or
`calculated:` and why. Open the browser's network tab and look for
`_server-islands`. The same reason is logged: in the dashboard, under the Worker's
Logs. If the date stops showing, look there first: the City may have changed its
rules or its page.
