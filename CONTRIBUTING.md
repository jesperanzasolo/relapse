# Contributing to relapse

Thanks for helping out. relapse is small on purpose, so the bar for new features is
"does this make reviewing problems faster or clearer?"

## Reporting bugs and ideas

Open an issue with the bug or feature template. Remove your OAuth client ID and Sheet links
from anything you paste. Security problems go through the repository's **Security** tab instead.

## Making a change

1. Fork the repo and create a branch from `main`.
2. Load `extension/` unpacked in Chrome with your own client ID (see the README) and make
   your change. Don't commit your client ID: keep the placeholder in `manifest.json`.
3. If you change `extension/sheets.js`, add or update a case in `test/sheets.test.cjs`.
4. Run `npm run check` and `npm test` (Node 18 or newer). CI runs the same.
5. Add a line under a new heading in `CHANGELOG.md` and bump `version` in
   `extension/manifest.json` and `package.json` for user-visible changes.
6. Open a pull request and fill in the template.

`main` is protected: every change, including the maintainer's, lands through a pull
request once CI's `check` job passes. Pull requests are squash-merged, so the PR title
becomes the commit message. Write it as a short summary of the change.

## Guidelines

- **No new dependencies or build step** unless there's a strong reason. Plain JavaScript keeps
  the extension easy to audit.
- **Keep permissions minimal.** A new permission needs a note in the README's Permissions
  table and in `PRIVACY.md`, and an update to the allow-list in `scripts/check.mjs`.
- **All network calls go through `background.js`.** Content scripts and the popup send it messages.
- **Never send data anywhere except the Google Sheets API, for the user's own Sheet.**
- Match the existing style: 2-space indents, semicolons, small functions.

## Maintainers

`scripts/setup-repo.sh` applies the repository settings and the `main` ruleset with
the GitHub CLI. Run it once after creating the repo, or again after changing it.

## Code of Conduct

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
