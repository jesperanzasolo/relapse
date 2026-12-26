# relapse

**Spaced-repetition review tracker for coding problems, for the ones you thought you knew.** Log each NeetCode attempt in one click,
keep the history in your own Google Sheet, and open what's due today straight from the toolbar.

[![CI](https://github.com/jesperanzasolo/relapse/actions/workflows/ci.yml/badge.svg)](https://github.com/jesperanzasolo/relapse/actions/workflows/ci.yml)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

> relapse is an independent project. It is not affiliated with or endorsed by NeetCode or Google.

## Why

Solving a problem once doesn't mean you'll solve it in an interview three weeks later.
relapse schedules each problem for review based on how the last attempt went, so the
problems you struggle with come back soon and the ones you've nailed get out of the way.

## Features

- **Log button on every NeetCode problem page.** Pick Clean, Shaky or Failed, add an optional
  note on what tripped you up, and it lands in your Sheet. Existing rows are updated, new
  problems get a new row with a link.
- **Due list in the toolbar.** Problems due today, Failed first, then Shaky. One click opens the problem.
- **Badge count** of problems due, refreshed every hour.
- **Your data, your Sheet.** No server, no analytics. Sign in with Google and edit the Sheet by hand any time.

## How reviews are scheduled

| Result | Streak | Next review |
| --- | --- | --- |
| ❌ Failed | resets to 0 | tomorrow |
| ⚠️ Shaky | unchanged | in 3 days |
| ✅ Clean | +1 | in 7 days (streak 1), 14 days (streak 2), retired at streak 3 |

The schedule lives in a formula in the Sheet's **Next review** column, so you can change it there.
When relapse adds a row, it copies the formula from the row above, so your version carries over.
Typing a value such as `Retired` in that column takes a problem out of the rotation for good.

## How it works

```
NeetCode page ──(Log)──► extension ──Sign in with Google──► Google Sheets API ──► your Sheet
toolbar popup ◄──────── due list ◄──────────────────────────┘
```

The extension signs in with `chrome.identity` and calls the Google Sheets API directly.
There is no server in between. Google OAuth for Chrome extensions needs a client ID tied to
the extension's ID, so each person who runs relapse unpacked makes their own client in
Google Cloud once (free, about 5 minutes).

## Setup

### 1. Google Cloud (one time)

The manifest has a fixed `key`, so the unpacked extension always gets this ID:

```
ilamaebekchemihlcapnjhampjemcnea
```

In the [Google Cloud console](https://console.cloud.google.com/), in any project of yours:

1. **APIs & Services > Library**: enable the **Google Sheets API**. (The Drive API is not needed.)
2. **Google Auth Platform > Audience**: choose **External**, keep it in **Testing**, and add your
   own Google account under **Test users**. Fill in the app name and your email on the
   **Branding** page if asked.
3. **Google Auth Platform > Clients > Create client**: type **Chrome Extension**, Item ID
   `ilamaebekchemihlcapnjhampjemcnea`. Copy the **Client ID**.

### 2. Install the extension

1. Download or clone this repository.
2. Open `extension/manifest.json` and replace `YOUR_CLIENT_ID.apps.googleusercontent.com`
   in `oauth2.client_id` with your Client ID. Keep this change local: don't commit it.
3. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and pick
   the `extension` folder. Check that the card shows the ID above.
4. The Settings page opens. Press **Sign in with Google** and allow access to your spreadsheets.
   Google warns that the app isn't verified because it's your own client: choose **Continue**.
5. Paste a link to your tracker Sheet and press **Connect**, or press **Create a new tracker Sheet**.
6. Pin relapse from the puzzle-piece menu so the due count is always visible.

### Already have a tracker Sheet?

relapse expects a tab named **Tracker** with a header on row 4 and data from row 5 in these
columns: Problem (a `HYPERLINK` to the NeetCode problem), Pattern, Last attempt, Result,
Streak, Next review, Notes. If the Sheet has no Tracker tab, relapse adds one with this layout.

### Why the full spreadsheets scope?

relapse asks for `https://www.googleapis.com/auth/spreadsheets` so it can open a Sheet you
already have. The narrower `drive.file` scope only covers files the app created or that you
pick in Google's file picker, and the picker can't load inside a Manifest V3 extension page.
relapse only ever opens the one Sheet you connect.

### Signed out after a week?

Google expires sign-ins for apps in **Testing** after 7 days, so you may need to press
**Sign in with Google** again weekly. To stop that, set the app to **In production** on the
**Audience** page. For a personal app with under 100 users, Google shows an "unverified app"
warning at sign-in but doesn't require verification.

If you publish relapse to the Chrome Web Store, the store assigns a different ID, so you'll
need a new OAuth client for that ID.

## Usage

- On a NeetCode problem page, press **✓ Log** at the bottom right, above the Run and Submit bar.
  Drag it anywhere if it's in the way: relapse remembers the spot. Choose a pattern the first
  time you log a problem, add a note if you like, then press a result. It saves right away.
- Click the relapse icon to see what's due. Click a problem to open it.
- Press **↻** in the popup to refresh after editing the Sheet by hand.

## Permissions

| Permission | Why |
| --- | --- |
| `identity` | Sign in with Google to get an access token for the Sheets API. |
| `storage` | Saves which Sheet you connected, and caches the due list. |
| `alarms` | Refreshes the badge count once an hour. |
| `https://sheets.googleapis.com/*` | Reads and writes your tracker Sheet. |
| `https://oauth2.googleapis.com/*` | Revokes access when you press **Sign out**. |
| Content script on `https://neetcode.io/*` | Shows the Log button on problem pages. |
| OAuth scope `spreadsheets` | See [Why the full spreadsheets scope?](#why-the-full-spreadsheets-scope) |

See [PRIVACY.md](PRIVACY.md) for exactly what data is read, stored and sent.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Settings says the client ID is missing | Paste your Client ID into `extension/manifest.json`, then press reload on the relapse card. |
| "bad client id" or sign-in window closes at once | The client's Item ID must be `ilamaebekchemihlcapnjhampjemcnea`, and the card in `chrome://extensions` must show that ID. |
| "Access blocked" or "access_denied" | Add your Google account under **Test users** on the **Audience** page. |
| "Google Sheets API has not been used in project" | Enable the Google Sheets API in the same Cloud project as the client. |
| Asked to sign in again | Normal once a week while the app is in Testing. See above. |
| "No tab named Tracker" | Press **Change** in Settings and connect the Sheet again: relapse adds the tab. |
| Log button missing after updating the extension | Refresh the NeetCode tab. |

## Development

```
extension/            Manifest V3 extension (service worker, content script, popup, options)
extension/sheets.js   Google Sheets API client: read the tracker, log attempts, build the template
test/                 Tests against an in-memory fake of the Sheets API
scripts/check.mjs     Syntax and manifest checks (run in CI)
scripts/package.sh    Builds dist/relapse-<version>.zip
scripts/setup-repo.sh One-time GitHub settings and branch ruleset (maintainers)
```

```bash
npm run check     # syntax + manifest checks, needs Node 18+
npm test          # Sheets client tests, no network
npm run package   # zip the extension into dist/
```

There are no dependencies to install. After editing extension files, press the reload icon on
the relapse card in `chrome://extensions` and refresh any open NeetCode tabs.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md). For help, see [SUPPORT.md](SUPPORT.md).

## License

[MIT](LICENSE) © 2026 Jonathan Esperanza
