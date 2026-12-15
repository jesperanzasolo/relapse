# Privacy

relapse has no server of its own, no analytics and no tracking. Your data stays
in your Google Sheet and your browser.

## What the extension reads

- **NeetCode problem pages** (`https://neetcode.io/*`): the page address and
  title, to know which problem you are on. It does not read your code, your
  submissions or your NeetCode account.

## What it stores in your browser

| Where | What |
| --- | --- |
| `chrome.storage.sync` | Your web app URL and token. Chrome syncs this to your own Google account if Chrome sync is on. |
| `chrome.storage.local` | A cached copy of your due list, so the popup opens instantly. |

## What it sends, and where

Only to the Apps Script web app **you** deploy from your own Google Sheet
(`script.google.com`). Each request carries your token and, when you log an
attempt, the problem's name, link, pattern, result, date and your note.

Nothing is sent to the author of relapse, to NeetCode or to any other third party.

## Removing your data

- Uninstall the extension to clear everything it stored in Chrome.
- Delete the deployment (Deploy > Manage deployments > Archive) to switch off the web app.
- Your Sheet is yours: edit or delete it like any other file.
