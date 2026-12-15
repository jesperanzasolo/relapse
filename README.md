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
- **Your data, your Sheet.** No server, no account, no analytics. Edit the Sheet by hand any time.

## How reviews are scheduled

| Result | Streak | Next review |
| --- | --- | --- |
| ❌ Failed | resets to 0 | tomorrow |
| ⚠️ Shaky | unchanged | in 3 days |
| ✅ Clean | +1 | in 7 days (streak 1), 14 days (streak 2), retired at streak 3 |

The schedule lives in a formula in the Sheet's **Next review** column, so you can change it there.

## How it works

```
NeetCode page ──(Log)──► extension ──HTTPS + token──► Apps Script web app ──► your Google Sheet
toolbar popup ◄──────── due list ◄───────────────────┘
```

The extension talks to a small [Apps Script](https://developers.google.com/apps-script) web app
that you deploy from your own Sheet. The web app runs as you, so it can edit your Sheet while
the Sheet itself stays private. Every request must carry a secret token that only you have.

Why not sign in with Google directly from the extension? That needs a Google Cloud project,
an OAuth consent screen and a client ID per install. The Apps Script route takes about ten
minutes and needs none of that.

## Setup (about 10 minutes)

### 1. Make your Sheet and web app

1. Create a new, empty Google Sheet.
2. Open **Extensions > Apps Script**. Delete the starter code, paste in
   [`apps-script/Code.gs`](apps-script/Code.gs) and save.
3. Pick **setup** in the function menu and press **Run**. Approve the access prompt.
   Google warns that the app isn't verified because it's your own script: choose
   **Advanced**, then **Go to (project name)**.
4. `setup()` builds the **Tracker** tab and prints a token in the **Execution log**. Copy it.
5. Press **Deploy > New deployment**, choose **Web app**, set **Execute as: Me** and
   **Who has access: Anyone**, then **Deploy**. Copy the web app URL (it ends in `/exec`).

"Anyone" lets the extension reach the web app without a Google sign-in. The token is what
keeps others out, so keep the URL and token private.

### 2. Install the extension

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and pick the `extension` folder.
4. The Settings page opens. Paste the web app URL and token, then press **Save and test**.
5. Pin relapse from the puzzle-piece menu so the due count is always visible.

### Already have a tracker Sheet?

relapse expects a tab named **Tracker** with a header on row 4 and data from row 5 in these
columns: Problem (a `HYPERLINK` to the NeetCode problem), Pattern, Last attempt, Result,
Streak, Next review, Notes. `setup()` leaves an existing Tracker tab untouched.

## Usage

- On a NeetCode problem page, press **✓ Log** at the bottom right. Choose a pattern the first
  time you log a problem, add a note if you like, then press a result. It saves right away.
- Click the relapse icon to see what's due. Click a problem to open it.
- Press **↻** in the popup to refresh after editing the Sheet by hand.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Saves your web app URL and token, and caches the due list. |
| `alarms` | Refreshes the badge count once an hour. |
| `https://script.google.com/*`, `https://script.googleusercontent.com/*` | Talks to your Apps Script web app. |
| Content script on `https://neetcode.io/*` | Shows the Log button on problem pages. |

See [PRIVACY.md](PRIVACY.md) for exactly what data is read, stored and sent.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Wrong token" | Run `showToken` in the Apps Script editor and paste the token again. |
| Changes to `Code.gs` have no effect | **Deploy > Manage deployments > Edit > Version: New version**. The URL stays the same. |
| Log button missing after updating the extension | Refresh the NeetCode tab. |
| "No tab named Tracker" | Run `setup()` again, or rename your tracker tab to **Tracker**. |

## Development

```
apps-script/Code.gs   Web app: reads and writes the Sheet, builds the template
extension/            Manifest V3 extension (service worker, content script, popup, options)
scripts/check.mjs     Syntax and manifest checks (run in CI)
scripts/package.sh    Builds dist/relapse-<version>.zip
```

```bash
npm run check     # syntax + manifest checks, needs Node 18+
npm run package   # zip the extension into dist/
```

There are no dependencies to install. After editing extension files, press the reload icon on
the relapse card in `chrome://extensions` and refresh any open NeetCode tabs.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Jonathan Esperanza
