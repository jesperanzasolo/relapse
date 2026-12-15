# Contributing to relapse

Thanks for helping out. relapse is small on purpose, so the bar for new features is
"does this make reviewing problems faster or clearer?"

## Reporting bugs and ideas

Open an issue with the bug or feature template. Remove your web app URL and token from
anything you paste. Security problems go through the repository's **Security** tab instead.

## Making a change

1. Fork the repo and create a branch from `main`.
2. Load `extension/` unpacked in Chrome (see the README) and make your change.
3. If you change `apps-script/Code.gs`, test it in your own Sheet and redeploy the web app
   as a new version.
4. Run `npm run check` (Node 18 or newer). CI runs the same checks.
5. Add a line under a new heading in `CHANGELOG.md` and bump `version` in
   `extension/manifest.json` and `package.json` for user-visible changes.
6. Open a pull request and fill in the template.

## Guidelines

- **No new dependencies or build step** unless there's a strong reason. Plain JavaScript keeps
  the extension easy to audit.
- **Keep permissions minimal.** A new permission needs a note in the README's Permissions
  table and in `PRIVACY.md`, and an update to the allow-list in `scripts/check.mjs`.
- **All network calls go through `background.js`.** Content scripts and the popup send it messages.
- **Never send data anywhere except the user's own web app.**
- Match the existing style: 2-space indents, semicolons, small functions.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
