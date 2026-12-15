# Privacy

relapse has no server of its own, no analytics and no tracking. Your data stays
in your Google Sheet and your browser.

## What the extension reads

- **NeetCode problem pages** (`https://neetcode.io/*`): the page address and
  title, to know which problem you are on. It does not read your code, your
  submissions or your NeetCode account.
- **The one Google Sheet you connect**: the **Tracker** tab, to find due problems
  and update rows when you log an attempt.

## Google sign-in

relapse signs in with Chrome's built-in `chrome.identity`. Chrome keeps the access
token; relapse never sees your password.

It asks for one OAuth scope, `https://www.googleapis.com/auth/spreadsheets`, which
lets it read and edit Google Sheets in your account. relapse uses it only on the
Sheet you connect in Settings, or a new Sheet it creates for you when you ask.
The Google Drive API and your other files are not touched.

The OAuth client is one you create in your own Google Cloud project, so no one
else's app is in the loop.

## What it stores in your browser

| Where | What |
| --- | --- |
| `chrome.storage.sync` | The ID, title and link of the Sheet you connected. Chrome syncs this to your own Google account if Chrome sync is on. |
| `chrome.storage.local` | A cached copy of your due list, so the popup opens instantly, and where you dragged the Log button. |

## What it sends, and where

Only to the Google Sheets API (`sheets.googleapis.com`), for your own Sheet. When you
log an attempt it writes the problem's name, link, pattern, result, date and your note.
When you press **Sign out**, it asks Google (`oauth2.googleapis.com`) to revoke the token.

Nothing is sent to the author of relapse, to NeetCode or to any other third party.

## Removing your data

- Press **Sign out** in Settings, then uninstall the extension to clear everything it stored in Chrome.
- Remove relapse's access any time at [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
- Your Sheet is yours: edit or delete it like any other file.
