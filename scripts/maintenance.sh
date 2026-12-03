#!/usr/bin/env bash
# The maintenance lock for the live site.
#
#   npm run lock [-- "a note under the message"]   hold the site on its loading screen
#   npm run unlock                                 open it again
#   npm run lock:status                            locked or not, and the last deploy
#
# Locked, every visitor sees the loading screen saying UNDER MAINTENANCE
# (and the note, or "DinoWeb is being fixed and will be back soon."); the site
# never opens. The state is the repository variable MAINTENANCE, which the
# Pages workflow reads when it builds (.github/workflows/pages.yml), so it
# lasts across later pushes to main until unlocked. Locking or unlocking
# republishes main without re-running the tests (they ran when it was
# pushed): a few minutes. Needs the GitHub CLI (gh), signed in.
set -euo pipefail

SITE_URL="https://cocoasaur.github.io/DinoWeb/"
WORKFLOW="pages.yml"

command -v gh >/dev/null || { echo "Needs the GitHub CLI (gh): https://cli.github.com" >&2; exit 1; }

state() { gh variable get MAINTENANCE 2>/dev/null || echo off; }

redeploy() {
  local before
  before=$(gh run list --workflow "$WORKFLOW" --limit 1 --json databaseId --jq '.[0].databaseId // 0')
  gh workflow run "$WORKFLOW" --ref main -f redeploy-only=true
  # (The new run takes a moment to appear.)
  local run=""
  for _ in $(seq 1 30); do
    run=$(gh run list --workflow "$WORKFLOW" --limit 1 --json databaseId --jq '.[0].databaseId // 0')
    [ "$run" != "$before" ] && break
    sleep 2
  done
  [ "$run" != "$before" ] || { echo "The deploy didn't start; see the Actions tab." >&2; exit 1; }
  echo "Deploying: $(gh run view "$run" --json url --jq .url)"
  gh run watch "$run" --exit-status --interval 10 >/dev/null || { echo "The deploy failed: gh run view $run --log-failed" >&2; exit 1; }
}

# Waits until the live page is (or isn't) the locked build. Pages takes a
# minute or two to publish.
confirm() {
  local want=$1
  for _ in $(seq 1 40); do
    # (The page is read whole first: piped straight into grep -q, curl was
    # cut off at the first match, failed, and pipefail counted it as no match.)
    page=$(curl -fsSL "${SITE_URL}?v=$(date +%s)" 2>/dev/null || true)
    if [[ $page == *'"note":'* ]]; then live=on; else live=off; fi
    if [ "$live" = "$want" ]; then
      [ "$want" = on ] && echo "Locked: $SITE_URL shows UNDER MAINTENANCE." || echo "Unlocked: $SITE_URL is open."
      echo "(A visitor's browser may show its cached copy once more, then updates.)"
      return
    fi
    sleep 15
  done
  echo "Deployed, but the live page hasn't changed yet; check $SITE_URL in a few minutes." >&2
}

case "${1:-status}" in
  lock)
    note="${2:-}"
    gh variable set MAINTENANCE --body on
    if [ -n "$note" ]; then gh variable set MAINTENANCE_NOTE --body "$note"
    else gh variable delete MAINTENANCE_NOTE >/dev/null 2>&1 || true
    fi
    redeploy
    confirm on
    ;;
  unlock)
    gh variable set MAINTENANCE --body off
    gh variable delete MAINTENANCE_NOTE >/dev/null 2>&1 || true
    redeploy
    confirm off
    ;;
  status)
    echo "MAINTENANCE: $(state)"
    note=$(gh variable get MAINTENANCE_NOTE 2>/dev/null || true)
    [ -n "$note" ] && echo "Note: $note"
    gh run list --workflow "$WORKFLOW" --limit 1
    ;;
  *)
    echo "Usage: scripts/maintenance.sh lock [note] | unlock | status" >&2
    exit 2
    ;;
esac
