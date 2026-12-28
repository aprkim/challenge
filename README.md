# challenge.lihallc.com

Mobile-first check-in app for community challenges. Static HTML/CSS/JS with no build step, hosted on **GitHub Pages**. Data lives in **Firestore in its own Firebase project, `lihallc-challenge`** (free Spark plan), with anonymous sign-in.

- `/exercise/3`: a challenge from `challenges.json`. Numeric slugs have no leading zeros; `/exercise/03` and `/exercise/003` redirect to `/exercise/3`.
- A season page has three states worked out from its dates on every visit, never stored: check-in while it runs (through the bonus day), and read-only results from the day after (totals, how many reached the goal, finisher names, a link to `/notify/`).
- `/exercise`: redirects to the current challenge (the latest one that has started, else the next one to start)
- `/`: the hub (`index.html`). Lists in-progress, upcoming and past challenges from `challenges.json` by date, with a link to the signup page. It loads no Firebase.
- `/notify/`: email signup for upcoming challenges. Visitors tick 운동, 영어 or both. `?c=exercise` or `?c=english` preselects one; `utm_*` params are saved with the signup.
- `/unsubscribe/?t=<token>`: one-click unsubscribe, linked from every email.
- `/admin/`: the owner's subscriber list (counts, list, CSV). Google sign-in; `firestore.rules` lets only the owner's user id read. Needs the Google provider enabled and the site's domain under Authorized domains in Firebase Authentication.

GitHub Pages has no URL rewrites, so `404.html` is the check-in app shell and serves `/exercise` and every season route. `index.html` is the hub.

## Go live (one time)

1. **Firestore rules**: in the Firebase console, open the lihallc-challenge project → Firestore → **Rules**. Replace everything with the contents of `firestore.rules` and click **Publish**. Or, from this repo, run `npm run deploy:rules`.
2. **GitHub Pages**: in the repo's Settings → Pages, choose "Deploy from a branch", `main`, `/ (root)`. The `CNAME` file already says `challenge.lihallc.com`.
3. **DNS**: wherever lihallc.com's DNS is managed, add a CNAME record `challenge` → `aprkim.github.io`. Then tick "Enforce HTTPS" in Pages once the certificate is issued.

## Launching the next challenge

Share `challenge.lihallc.com/exercise` with the group. It always opens the current challenge, so the link never changes.


Add an entry to `challenges.json` with slug `"4"` and its title and dates, then push. `/exercise/4` works right away, and `/exercise` switches to it on its start date. Each challenge's data sits under its own key (`exercise-4`), so nothing carries over.

Add `"hidden": true` to an entry to keep it reachable by its URL (e.g. `/exercise/test` for trying things out) without `/exercise` ever sending people there.

## Data

`challenges/{category}-{slug}/participants/{lowercased name}` → `{ name, createdAt, dates: ['2026-11-20', …] }`

- **Names**: the lowercased name is the document id, so names are unique per challenge regardless of case. The rules enforce this.
- **Check-ins**: added and removed with `arrayUnion` / `arrayRemove`, which are idempotent and safe from two devices at once. The rules allow at most one new well-formed date per write and nothing else to change. Dates outside the challenge are never counted.
- **Identity**: no login. The participant id is stored in `localStorage` per challenge. "Not you?" clears it.
- **Today**: taken from the viewer's local date, so Korea and the US each see their own today.
- **Saving**: optimistic, through Firestore's local writes. If the server rejects a write, the SDK reverts it and a toast appears. The Everyone screen updates live.

## Email list

`subscribers/{random token}` → `{ email, categories: ['exercise','english'], source: { page, utm_* }, consentAt, unsubscribed, participant?, unsubscribedAt? }`

- The token is made on the visitor's device and is the unsubscribe link. The rules let anyone create a row and set `unsubscribed: true` on a token they hold, and let nobody edit or delete. Only the owner's user id (pinned in `isOwner()`) can read or list, on `/admin/`.
- The same address can sign up twice (the site can't read the list to check). **Sending rule: one email per address.** Group rows by `email`. If the latest thing that address did was unsubscribe (its newest `unsubscribedAt` is later than its newest live row's `consentAt`), leave it out. Otherwise it receives, for the categories of its rows that are not unsubscribed, added together. `dedupe()` in `assets/admin.js` does exactly this for the `/admin/` list and CSV; there is no sending script yet, and it must use the same rule.
- Robots: `robots.txt` on challenge.aprkim.com is served by Cloudflare, not by this repo. `sitemap.xml` is written by the build.
- **After changing `firestore.rules`, publish them** (step 1 of "Go live"). Until the `subscribers` rules are published, signups are rejected.

## Development

```bash
npm run dev
```
Serves the app at http://localhost:8080 against production Firestore.

```bash
npm test
```
Unit tests for the calendar logic and the page files.

```bash
npm run e2e
```
`npm run e2e:notify` does the same for `/notify/` and `/unsubscribe/`. Both run two emulated phones against the Firebase emulators, using the real SDK and `firestore.rules`. Needs `firebase-tools` and Playwright. The emulators use a `demo-` project, so tests never touch production. If gstatic.com is blocked, set `FIREBASE_SDK_DIR` to `node_modules/firebase` from `firebase@10.12.5`.

## Building pages

Run `npm run build` after changing any page, anything in `assets/`, or `challenges.json`, and commit the result.

- It fills each page's `<head>` (title, description, link-preview tags) and adds a version to asset URLs, so a deploy shows up at once instead of after the 4-hour asset cache.
- It writes a real file for every category and season (`/exercise/`, `/exercise/3/`), so those URLs answer 200. Unknown paths still get `404.html`.
- The site address is read from `SITE_URL` if set, otherwise from the `CNAME` file. It is not written anywhere else.
- `npm test` fails if the built pages are stale.
- `node scripts/make-og.mjs` redraws the link-preview image `assets/og.png`.
- `node scripts/make-icons.mjs` redraws `/favicon.ico` and `/apple-touch-icon.png` from `assets/icon.svg`.

## Join codes

No season uses a join code at the moment: the link shared in the group chat is the way in. The feature is kept. A season with `"protected": true` in `challenges.json` asks each device once for a join code. To drop a code again, remove `protected` and press 코드 끄기 on `/admin/`; a saved code keeps the rules closed until then.

- Set the code on `/admin/` (참여 코드). Saving one closes that season: only people who entered a code can join or check in. `firestore.rules` enforces this, not just the screen.
- Share the link `/admin/` shows (`/english/1/?code=...`) in the group chat, so nobody has to type the code.
- Seasons without a saved code work as before. Results of ended seasons are open to everyone.
- Stored in Firestore under `challenges/{key}/gate/on`, `codes/{code}` and `members/{user id}`.
