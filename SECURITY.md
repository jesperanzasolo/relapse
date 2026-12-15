# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub:
**Security** tab > **Report a vulnerability** on this repository.
Do not open a public issue for a security problem.

You can expect a reply within a week. Include steps to reproduce and the
version from `extension/manifest.json`.

## How relapse handles access

- Sign-in goes through Chrome's `chrome.identity`. Chrome stores and refreshes the
  OAuth token; relapse holds it only for the length of a request.
- The OAuth client ID is not a secret, but it is tied to your Google Cloud project.
  Keep it out of commits and pull requests (the repository ships a placeholder).
- The manifest `key` is a public key that fixes the extension ID. There is no matching
  private key in the repository, and none is needed to load the extension unpacked.
- To cut off access, press **Sign out** in Settings, or remove relapse at
  [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
