# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/).

## [2.1.1] - 2026-12-26

### Fixed
- New rows keep your Sheet's own **Next review** formula. relapse copies it from the nearest
  row above (as if you dragged it down) instead of writing its built-in formula, so a schedule
  you changed in the Sheet carries over. The built-in formula is used only when the Sheet has none.
- Logging a problem no longer overwrites a **Next review** cell that holds text, such as
  `Retired` typed by hand. Only an empty cell gets a formula.

## [2.1.0] - 2026-12-15

### Fixed
- The Log button no longer covers NeetCode's Submit button: its default spot is above the
  page's bottom bar.

### Added
- Drag the Log button anywhere on the page; relapse remembers the spot. "Reset button
  position" in the Log panel puts it back.
- The Log panel opens below the button when there isn't room above it.
- `scripts/setup-repo.sh`: one-time GitHub settings and a ruleset protecting `main`.
- Dependabot for GitHub Actions, CODEOWNERS, Code of Conduct and SUPPORT.md.

## [2.0.0] - 2026-12-15

### Changed
- **Sign in with Google** replaces the Apps Script web app and token. The extension now reads
  and writes your Sheet through the Google Sheets API with `chrome.identity`.
- Settings page: sign in, then paste a link to an existing tracker Sheet or create a new one.
- A Sheet without a **Tracker** tab gets one added, with the full layout.
- The manifest has a fixed `key`, so the extension ID stays the same for your OAuth client.

### Removed
- `apps-script/Code.gs` and the web app setup.

### Added
- `npm test`: runs the Sheets client against an in-memory fake of the Sheets API.

## [1.0.0] - 2026-12-15

### Added
- Log button on NeetCode problem pages: record Clean, Shaky or Failed with an optional note and pattern.
- Toolbar popup listing problems due today (Failed first, then Shaky), with one click to open each.
- Badge with the number of problems due, refreshed hourly.
- Apps Script web app that reads and writes your own Google Sheet, protected by a secret token.
- `setup()` builds the Tracker tab (headers, result dropdown, Next review formula, highlighting) in an empty Sheet.
