# Runbook

Started in P5. It covers the preview site, listmonk on your machine and the live
listmonk; later steps add the rest.

**This repo is public.** Never write a token, an account ID or anyone's name or
email here.

## The preview site

One Cloudflare Worker, `lewelling-preview`, serves the built pages and renders the
meeting date. It has no
domain of its own and no DNS records. It passes signups to a second Worker: see
"The signup Worker" below.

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
3. **Deploy once by hand**, so that both Workers exist, the signup Worker first:
   `pnpm deploy:signup`, then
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

## The signup Worker

`lewelling-preview-signup`, in `worker/`, is the signup API. It has no public
address: only the site's Worker reaches it, over a private binding. It is a
Worker of its own because it holds a Durable Object (the counters for the signup
limits), and Cloudflare gives such a Worker no address per version. In one
Worker, pull requests would have no previews.

**The preview accepts no signup.** It has no listmonk, so the Worker answers 502
to every valid signup, stores nothing and sends nothing. That includes the bot
traps, which pretend to succeed on the real site. The `hosting` tests check this
after every publish. The Worker decides by its settings: if `LISTMONK_URL`,
`LISTMONK_LIST` or `HASH_KEY` is missing, nothing is accepted.

**GitHub does not deploy it.** Its token is for the site's Worker only. When a
branch changes `worker/` or `src/lib/validation.ts`, deploy the signup Worker
yourself, from that branch, **before you push it**, and again before you merge if
it changed since. Pushing a branch with a pull request publishes its preview, and
merging publishes `main`, both at once and both using the signup Worker that is
deployed. If there is none yet, Cloudflare refuses to publish the site.

```sh
pnpm check && pnpm test
pnpm exec cf auth login
pnpm deploy:signup --dry-run
pnpm deploy:signup
pnpm exec cf auth logout
```

The dry run shows what would be sent, and sends nothing. It must list `DAILY_CAP`,
`MIN_ANSWER_MS` and `SIGNUPS_OPEN (false)`, and nothing else. `LISTMONK_URL` there
means that a test setting, or `SITE=live`, is still in your terminal: close it and use a
new one.

- **A pull request's preview uses the signup Worker that is deployed**, not its
  own. Its changes to `worker/` are tested in CI, in Cloudflare's local runtime.
- **Keep it working with the site that is already there**, on `main` and in other
  pull requests: they use the new signup Worker from the moment you deploy it.
- **If the pull request is dropped**, deploy the signup Worker again from `main`.
- **Rollback** works as below, with `--worker lewelling-preview-signup`, but not
  to a version from before a Durable Object class was added, renamed or deleted.

It keeps keyed hashes of email addresses and IP networks, never the addresses.
They are deleted after 24 hours and 10 minutes. Cloudflare can restore a Durable
Object's deleted data for 30 days, and only the account's owner can ask for that.

### The hash key

`HASH_KEY` turns addresses into those hashes. Anyone who has both the key and the
hashes can find the addresses by trying them. **The preview needs none.** A
signup Worker with a listmonk (from P10 on) accepts nothing without one, and its
log then says so. It must be at least 32 random bytes in hex.

**It is set for the first time** in step 12 of "The live listmonk".

**Replace it** if someone may have seen it, or it is lost. Use your own terminal, not a
chat or an AI tool. This deploys the live signup Worker, `lewelling-signup`, so do it from
`main`. `SITE=live` is what chooses that Worker: without it, these commands are about the
preview's. The key goes from `openssl` to Cloudflare through a private temporary file
outside the repo, and is never shown:

```sh
git switch main && git pull && pnpm install --frozen-lockfile
pnpm exec cf auth login
list=$(gh variable get LISTMONK_LIST --env production)
SITE=live LISTMONK_LIST=$list pnpm build:signup &&
  jq -r .name worker/.cloudflare/output/v1/workers/default/worker.config.json
```

**Go on only if that ends with `lewelling-signup`.** The other secrets stay as they are.
The list near the end shows only the names of the secrets:

```sh
secrets=$(mktemp)
printf '{"HASH_KEY":"%s"}' "$(openssl rand -hex 32)" > "$secrets"
SITE=live LISTMONK_LIST=$list pnpm deploy:signup --secrets-file "$secrets"
rm "$secrets"
pnpm exec cf workers secrets list --worker lewelling-signup
pnpm exec cf auth logout
```

The daily cap keeps counting, but earlier addresses are no longer recognized: for one day,
an address can get a second confirmation email.

**Keep it in Cloudflare only.** Don't make a copy: Cloudflare never shows it
again, and nothing needs it back. Never put it in the repo, `.env`, GitHub, a
chat or an email.

## listmonk on your machine

listmonk 6.2.0 with its database and Mailpit, which catches every email and shows it.
Nothing can be sent to anyone: the three are on a network with no way out, and a test
checks that. It needs Docker.

`up` starts it, applies `infra/listmonk/` and prints the addresses. `down` stops it and
keeps its data. `erase` stops it and deletes its data.

```sh
pnpm listmonk up
pnpm listmonk down
pnpm listmonk erase
```

- listmonk is at `http://127.0.0.1:9000/admin`, the emails at `http://127.0.0.1:8025`.
  Neither can be opened from another computer.
- **Passwords** are made on the first start, in `~/.config/lewelling-local/`. Sign in as
  `admin` with the one in `admin-password`. Never copy them into the repo or a chat. If
  you delete that folder, run `pnpm listmonk erase` too.
- After changing a page or the email in `infra/listmonk/`, run `up` again. It puts back
  our settings and the newsletter list's type and opt-in. It deletes no list, except
  listmonk's two samples on a new install. Don't rename "Lewelling NDA newsletter": `up`
  would make a second one.

**The tests** use copies of their own, with new passwords every time, and delete them.
`test:listmonk` takes about 3 minutes, and the "listmonk" job in CI does the same.
`time:listmonk` measures how long listmonk takes: run it with nothing else going on.

```sh
pnpm test:listmonk
pnpm time:listmonk
```

If a run is killed halfway, the next one clears up after it.

## The live listmonk

Written in P10, step 1. **Nothing here has been run yet**: steps 2 to 12 below do that,
and correct this page where it is wrong.

One machine on Fly.io, `lewelling-listmonk` in San José (`sjc`), runs listmonk and the
Cloudflare tunnel to it. The database is a Fly Managed Postgres cluster of its own, with
Postgres 17. Everything is in `infra/fly/`.

| Address | Who gets in |
| --- | --- |
| `news.lewellingmilwaukie.org` | Everyone, but only to the confirm and unsubscribe pages, their styles and logo, and newsletter pictures |
| `admin.lewellingmilwaukie.org` | People whom Cloudflare Access lets in, who then sign in to listmonk |
| `admin.…/api/public/lists` and `/subscription` | The signup Worker, with its Access service token |

- **There is no other way in.** The machine has no public address, and listmonk answers
  only inside it, so not on Fly's private network either.
- **The rules are in `infra/fly/tunnel.yml`.** The tunnel also checks Cloudflare's signed
  pass itself: if an Access application is deleted, the admin closes instead of opening.
- **Every start puts back our settings**, from `infra/listmonk/settings.json` and
  `infra/fly/live.json`. Change those files, not the settings page.
- **Until P11 it can email nobody**, and the live signup Worker answers every signup with
  an error: `SIGNUPS_OPEN` in `worker/cloudflare.config.ts` is off.

`test:fly` tests the image and the tunnel's rules, in Docker, in about 40 seconds.
`test:outside` tests the real addresses, from outside.

```sh
pnpm test:fly
pnpm test:outside
```

**Cost**, in San José for 30 days, from Fly's price pages on 2027-01-01: machine with
512 MB $4.41, database $4.00, 1 GB volume $0.15. Together **$8.56**. Fly's free $5 does
not apply: that plan is for personal organizations, and ends for a month that goes over $5.

### Set it up once

Use **your own terminal**. Not the chat with an AI tool, and not its `!` prefix, which
shows it what a command prints. Written as they are here, none of these commands shows a
password or a token, so don't shorten them.

1. **Bring the tools up to date:** `fly version upgrade` (0.5.46 or later), then
   `gh auth login`. You also need `jq`: if `jq --version` finds none, `brew install jq`.
2. **GitHub:** Settings > Environments > new environment `production`. Required reviewer:
   you. Deployment branches: `main` only. Turn off "Allow administrators to bypass". Leave
   "Prevent self-review" off while you are the only reviewer.
3. **Cloudflare Access.** In Zero Trust, choose the Free plan and a team name without
   anyone's name in it. It asks for payment details, and charges nothing. Then:
   - Integrations > Identity providers: add **One-time PIN**. It is no longer there by
     itself.
   - Service credentials: make a service token `lewelling-signup`, for 1 year. Its secret
     is shown once: put it in your password manager, and note the expiry date there.
   - Application **listmonk admin**: self-hosted, `admin.lewellingmilwaukie.org`, no path.
     One policy, Allow, with the email address of each admin. Login method: One-time PIN.
   - Application **listmonk signup API**: self-hosted, with two addresses,
     `admin.lewellingmilwaukie.org/api/public/lists` and
     `admin.lewellingmilwaukie.org/api/public/subscription`. One policy, **Service Auth**,
     with that token.
   - Put the team name and the "AUD tag" of each application in `infra/fly/fly.toml`. They
     are not secret.
4. **Fly.io: an organization of its own**, so that no other app is on the same private
   network. Add your card to it in the dashboard, under Billing.

   ```sh
   fly orgs create lewelling-nda
   ```

5. **The app, the volume and the database. The cost starts here.**

   ```sh
   fly apps create lewelling-listmonk --org lewelling-nda
   fly volumes create uploads --app lewelling-listmonk --region sjc --size 1
   fly mpg create --name lewelling-listmonk --org lewelling-nda --region sjc \
     --plan dev-256 --pg-major-version 17 --json | jq -r .id
   fly mpg attach <CLUSTER_ID> --app lewelling-listmonk --hide-connection-string
   ```

   The third shows only the database's ID, which the fourth needs. If it shows no ID, don't
   run it again: that could make a second database, which costs money too. Look with
   `fly mpg list --org lewelling-nda`.

6. **The tunnel**, with its rules in our files (`local`), not in Cloudflare's dashboard.

   ```sh
   pnpm exec cf auth login
   pnpm exec cf tunnels create --name lewelling-listmonk --config-source local | jq -r .id
   printf 'TUNNEL_TOKEN=%s\n' "$(pnpm exec cf tunnels token get <TUNNEL_ID> | jq -r .)" |
     fly secrets import --stage --app lewelling-listmonk
   ```

7. **The admin's password.** Make one of 32 letters and digits in your password manager.
   Without it the machine refuses to start: listmonk would let its first visitor become
   the admin.

   ```sh
   printf 'Password: '; read -rs password; echo
   printf 'LISTMONK_ADMIN_USER=admin\nLISTMONK_ADMIN_PASSWORD=%s\n' "$password" |
     fly secrets import --stage --app lewelling-listmonk
   unset password
   ```

8. **The deploy token**, for this one app. Fly cannot limit a token to a database.

   ```sh
   fly tokens create deploy --app lewelling-listmonk --name github --expiry 8760h |
     gh secret set FLY_API_TOKEN --env production
   ```

9. **Deploy:** on GitHub, Actions > Deploy > `listmonk`, and approve it. Then check, before
   there is any address. The list of IP addresses must be empty, and the log must say
   "listmonk and the tunnel are running":

   ```sh
   fly ips list --app lewelling-listmonk
   fly logs --app lewelling-listmonk
   ```

   The log also names `LISTMONK_LIST`. Save it on GitHub as a **variable** of the
   `production` environment. Then remove the admin's password from Fly:

   ```sh
   fly secrets unset LISTMONK_ADMIN_USER LISTMONK_ADMIN_PASSWORD --app lewelling-listmonk
   ```

10. **Cloudflare, so that email apps can unsubscribe people.** Security > Settings: turn
    **Bot Fight Mode** off. It is for the whole domain; the free plan cannot leave out one
    address. Rules > Configuration Rules, a new rule that turns off **Browser Integrity
    Check** and **Email Obfuscation** when:

    ```
    (http.host eq "news.lewellingmilwaukie.org") or (http.host eq
    "admin.lewellingmilwaukie.org" and starts_with(http.request.uri.path, "/api/public/"))
    ```

11. **DNS. This opens the addresses**, so do it last. Add two CNAME records, `news` and
    `admin`, both to `<TUNNEL_ID>.cfargotunnel.com`, proxied. Then at once open
    `https://admin.lewellingmilwaukie.org/admin`, sign in, and turn on two-factor in your
    listmonk profile.
12. **The live Workers.** GitHub's token cannot create Workers, so the first time deploy
    them yourself. Type the service token when asked:

    ```sh
    export SITE=live LISTMONK_LIST=<FROM_THE_LOG>
    secrets=$(mktemp)
    printf 'Client ID: '; read -r id; printf 'Client secret: '; read -rs secret; echo
    printf '{"HASH_KEY":"%s","ACCESS_CLIENT_ID":"%s","ACCESS_CLIENT_SECRET":"%s"}' \
      "$(openssl rand -hex 32)" "$id" "$secret" > "$secrets"
    pnpm deploy:signup --secrets-file "$secrets"
    rm "$secrets"; unset id secret
    pnpm build && pnpm exec cf deploy --prebuilt
    unset SITE LISTMONK_LIST
    pnpm exec cf auth logout
    ```

    Then make GitHub's token as for the preview, for `lewelling` and `lewelling-signup`
    only, for 1 year. Put it in the `production` environment as `CLOUDFLARE_API_TOKEN`,
    with `CLOUDFLARE_ACCOUNT_ID`.

    **The live site has no address yet**, so nobody can see it. To look at it before the
    launch, first protect the Worker `lewelling` with Access (its Access tab, All traffic),
    and only then set `workersDev` to `true` for it in `cloudflare.config.ts`.

### Test it from outside

```sh
DATABASE_HOST=direct.<CLUSTER_ID>.flympg.net \
  UNSUBSCRIBE=/subscription/<CAMPAIGN_UUID>/<SUBSCRIBER_UUID> pnpm test:outside
```

For `UNSUBSCRIBE`, use listmonk's own sample campaign and its made-up subscriber
`john@example.com`: add that one to the newsletter list and to the campaign's list first, and
check afterwards that it is unsubscribed. Then delete both made-up subscribers.

### If you lose your two-factor device

**Before it happens**, so that you can still get in:

- Save the recovery codes of **Fly.io, Cloudflare, GitHub and the email account** that gets
  the Access codes. Keep them in your password manager and once on paper, and not only on
  the phone that makes the codes.
- Give Cloudflare and GitHub a second method, such as a security key.

**listmonk has no recovery codes.** Turn its two-factor off from the machine:

1. Sign in to Fly.io, with a recovery code if that used the same device: `fly auth login`.
2. Turn it off for your listmonk username. This also signs everybody out, and so whoever
   has the device:

   ```sh
   fly ssh console --app lewelling-listmonk --command "twofa-off admin"
   ```

3. Sign in at `https://admin.lewellingmilwaukie.org/admin` and **turn two-factor on again at
   once**, with the new device.
4. If the device was lost or stolen, not just broken: change your listmonk password, in
   Zero Trust revoke your Access sessions, and remove the device from your Fly.io,
   Cloudflare, GitHub and email accounts.

Cloudflare Access itself asks for no device, only for a code sent to your email. **If you
cannot get into Fly.io either**, use its account recovery. Until a second person is an
admin (P13), nobody else can help.

### Tokens that expire

| What | Lasts | When it expires |
| --- | --- | --- |
| Access service token `lewelling-signup` | 1 year | **Every signup fails.** Refresh it in Zero Trust before that; its secret stays the same |
| Fly.io deploy token | 1 year | Deploys fail. Make a new one, as in step 8 |
| Cloudflare deploy token | 1 year | Deploys fail. Make a new one, as in step 12 |

### Take it all down

Do it in this order, in one go. Whoever signs up, confirms or unsubscribes after step 1 is
missing from the file.

1. **If real people are on the list, export them first**, while the admin can still be
   reached. Step 4 cannot be undone, and Fly does not say whether its own backups outlive
   the database. Sign in to listmonk, then open this address, which downloads a file:

   ```
   https://admin.lewellingmilwaukie.org/api/subscribers/export?list_id=<LIST_ID>&subscription_status=confirmed
   ```

   `<LIST_ID>` is the newsletter list's `id` at `/api/lists`, on the same host. Don't use
   the plain export: it also holds people who unsubscribed or never confirmed, and does not
   say who they are. Open the file and compare its number of people with listmonk's. Keep it
   somewhere private, never in this repo.
2. **Revoke the tokens**, so that nothing can be deployed again. Fly's first, because its
   list needs the app. The ID to revoke is that of "github":

   ```sh
   fly tokens list --app lewelling-listmonk
   fly tokens revoke <ID>
   ```

   In Cloudflare, delete the deploy token and the Access service token `lewelling-signup`:
   from then on every signup gets an error. Then delete GitHub's `production` environment.
3. **Delete the addresses**: the `news` and `admin` DNS records.
4. **Delete the app, then the database.** The first command deletes the machine, the volume
   and the secrets along with the app, but not the database. The second shows the
   database's ID, for the third:

   ```sh
   fly apps destroy lewelling-listmonk
   fly mpg list --org lewelling-nda
   fly mpg destroy <CLUSTER_ID>
   ```

5. In Cloudflare, delete the tunnel, both Access applications, and the Workers `lewelling`
   and then `lewelling-signup`.
6. Check Fly's Billing page the next day. Charges are for the time used. Stopping the
   machine is not enough: the database still costs $4, and the volume $0.15.

## Who owns each account

This repo is public, so this says which role, never a name, an email address or a
password. **Keep the names, and where the recovery codes are, in a private document that
the co-chairs can open.**

| Account | Owner | What depends on it |
| --- | --- | --- |
| Domain `lewellingmilwaukie.org` | The maintainer, in the same Cloudflare account | Every address, and all email. It must renew every year |
| Cloudflare | The maintainer | The site, signups, DNS, the tunnel and who gets into listmonk |
| Fly.io, organization `lewelling-nda` | The maintainer, with their card | listmonk, and the database with all subscribers |
| GitHub, this repo | The maintainer | The code, and deploys |
| listmonk, user `admin` | The maintainer | Newsletters and subscribers |

All of these are one person's until a second admin is added (P13). SMTP2GO, the shared
Gmail and Plausible are added to this table when they are set up, in P11 and P13.

## listmonk's version

**We stay on 6.2.0**, checked on 2027-01-01. It is the newest stable version. Six
vulnerabilities published since then cover it, and only the 7.0 betas fix them:

| CVE | What it is | What we do |
| --- | --- | --- |
| CVE-2026-128332 | Two-factor codes can be guessed without a real limit, by someone who has the password | Cloudflare Access in front of the admin |
| CVE-2026-128333 | A password reset signs in without the two-factor code, so an admin's mailbox is enough | Cloudflare Access in front of the admin |
| CVE-2026-138261 | Unsent newsletters can be read in the public archive | The archive is off; its addresses don't exist |
| CVE-2026-128334 | Forged Azure bounce reports can unsubscribe or delete people | Bounce webhooks are off; the address doesn't exist |
| CVE-2026-137575 | An admin limited to some lists can change other subscribers by importing a file | No limited accounts |
| CVE-2026-150444 | A made-up sign-in link can lead an admin to another website afterwards | Cloudflare Access; sign in only from a bookmark |

**Why that is acceptable:** none of them lets a stranger straight in, two need features
we don't use, and the others need an admin's password, mailbox, account or click. The
alternative is a beta with a new admin and breaking changes. It holds only with these
rules:

1. **Required in P10: Cloudflare Access covers all of `/admin`**, including `/admin/login`,
   `/admin/login/twofa`, `/admin/forgot` and `/admin/reset`, and listmonk's `/api` except
   the two addresses the signup Worker uses. Access is the real lock. listmonk's own
   two-factor stays on, as a weak second one.
2. **Every admin is fully trusted** while we are on 6.2.0. Make no accounts with fewer
   rights: they would not hold.
3. **Before launch, look for a stable 7.0**, and for new advisories:
   <https://github.com/knadh/listmonk/releases> and
   <https://github.com/knadh/listmonk/security/advisories>. The six above were not on
   that second page, so search <https://nvd.nist.gov> for "listmonk" as well.

**To change the version**, set the image and its digest in `infra/local/compose.yml` and
`infra/fly/Dockerfile`, read the release notes, and run `pnpm test:listmonk` and
`pnpm test:fly`. One test, "known limitation", should then
fail if the confirmation email's unsubscribe header was fixed. 7.0 changes the settings,
the sign-in pages and `app.from_email`.

## After any change to listmonk's settings

The signup Worker notices when the newsletter list is deleted, archived or made
private: every signup then gets a 502, and the log says that the list was not
found. It cannot notice these two, and visitors would still see "Check your inbox":

- the list was changed to **single opt-in**: people join without confirming
- **confirmation emails were turned off**: new people never get one

So after every settings change, and after updating listmonk:

1. In listmonk, check that the list is public and double opt-in, and that sending
   opt-in confirmations is on.
2. Sign up on the site with an address of your own that is not on the list. Use a
   really different one: at Gmail, Outlook, Hotmail, Live and iCloud, `+tags` count as
   the same address for 24 hours.
3. Check that the confirmation email arrives, and that listmonk shows the address
   as unconfirmed until you click the link.
4. Delete that test subscriber.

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
