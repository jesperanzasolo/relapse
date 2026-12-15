#!/usr/bin/env bash
# One-time GitHub settings for the relapse repository, the way an open-source
# project is usually set up. Safe to run more than once.
#
# Needs: the GitHub CLI (gh), signed in as a repo admin (gh auth login).
# Usage: ./scripts/setup-repo.sh [owner/repo]     (default: jesperanzasolo/relapse)
#
# What it does:
#   1. Description, topics, Issues on, Wiki/Projects/Discussions off
#   2. Merging: squash only, PR title as the commit title, delete merged branches,
#      offer "Update branch" on PRs that fall behind
#   3. Security: Dependabot alerts and security updates, secret scanning with push
#      protection, private vulnerability reporting
#   4. A ruleset on the default branch: changes go through a pull request, the CI
#      "check" job must pass on an up-to-date branch, linear history, no force
#      pushes, no deletion
set -euo pipefail

repo="${1:-jesperanzasolo/relapse}"
gh auth status >/dev/null 2>&1 || { echo "Run 'gh auth login' first." >&2; exit 1; }
echo "Configuring $repo"

# 1 + 2. General and merge settings
gh api -X PATCH "repos/$repo" --silent --input - <<'JSON'
{
  "description": "Spaced-repetition review tracker for NeetCode problems: a Chrome extension backed by your own Google Sheet.",
  "has_issues": true,
  "has_wiki": false,
  "has_projects": false,
  "has_discussions": false,
  "allow_squash_merge": true,
  "allow_merge_commit": false,
  "allow_rebase_merge": false,
  "allow_auto_merge": true,
  "allow_update_branch": true,
  "delete_branch_on_merge": true,
  "squash_merge_commit_title": "PR_TITLE",
  "squash_merge_commit_message": "PR_BODY",
  "security_and_analysis": {
    "secret_scanning": { "status": "enabled" },
    "secret_scanning_push_protection": { "status": "enabled" }
  }
}
JSON
echo "✓ description, features, merge options, secret scanning"

gh api -X PUT "repos/$repo/topics" --silent --input - <<'JSON'
{ "names": ["chrome-extension", "manifest-v3", "spaced-repetition", "neetcode",
            "leetcode", "interview-prep", "google-sheets"] }
JSON
echo "✓ topics"

# 3. Security features
gh api -X PUT "repos/$repo/vulnerability-alerts" --silent
gh api -X PUT "repos/$repo/automated-security-fixes" --silent
gh api -X PUT "repos/$repo/private-vulnerability-reporting" --silent
echo "✓ Dependabot alerts, security updates, private vulnerability reporting"

# 4. Ruleset protecting the default branch.
# Required approvals is 0 on purpose: with one maintainer, GitHub won't let you
# approve your own PR, so 1 would block every change. CODEOWNERS still requests
# the maintainer's review on outside PRs, and nothing merges without the PR + CI.
# 15368 is the GitHub Actions app, so only the real CI run can satisfy "check".
ruleset=$(cat <<'JSON'
{
  "name": "Protect main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_linear_history" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": true } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": true,
        "required_status_checks": [ { "context": "check", "integration_id": 15368 } ] } }
  ]
}
JSON
)
existing=$(gh api "repos/$repo/rulesets" --jq '.[] | select(.name == "Protect main") | .id' | head -n1)
if [ -n "$existing" ]; then
  echo "$ruleset" | gh api -X PUT "repos/$repo/rulesets/$existing" --silent --input -
  echo "✓ ruleset 'Protect main' updated"
else
  echo "$ruleset" | gh api -X POST "repos/$repo/rulesets" --silent --input -
  echo "✓ ruleset 'Protect main' created"
fi

echo "Done. From now on, changes to main go through a pull request."
