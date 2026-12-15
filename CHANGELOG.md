# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-15

### Added
- Log button on NeetCode problem pages: record Clean, Shaky or Failed with an optional note and pattern.
- Toolbar popup listing problems due today (Failed first, then Shaky), with one click to open each.
- Badge with the number of problems due, refreshed hourly.
- Apps Script web app that reads and writes your own Google Sheet, protected by a secret token.
- `setup()` builds the Tracker tab (headers, result dropdown, Next review formula, highlighting) in an empty Sheet.
