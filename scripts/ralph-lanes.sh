#!/usr/bin/env bash
# ralph-lanes.sh — set up two parallel Ralph lanes, each in its own git worktree.
#
#   server lane → ccs max    → worktree ../<repo>-server on branch lane/server
#   client lane → ccs paola  → worktree ../<repo>-client on branch lane/client
#
# Both lanes rebase onto origin/$RALPH_BASE_BRANCH (default: develop) before each issue and push
# their commits straight back to it, so each lane sees the other's work on its next issue.
# Issues are split by label: `lane:server` / `lane:client` (see ralph-next.sh). Cross-lane
# "## Blocked by" links make a lane wait (see ralph.sh) until the other lane closes the blocker.
#
# Usage: ./scripts/ralph-lanes.sh <prd-issue-number> [iterations]
#   Creates or refreshes the worktrees, then prints the command to run in each terminal.
#   Set RALPH_LANES_RUN=1 to also open both loops in new macOS Terminal windows.
set -euo pipefail

PRD_ISSUE="${1:-}"
MAX_ITER="${2:-20}"
if ! [[ "$PRD_ISSUE" =~ ^[0-9]+$ ]]; then
	echo "Usage: $0 <prd-issue-number> [iterations]" >&2
	exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"
REPO_NAME="$(basename "$ROOT_DIR")"
BASE_BRANCH="${RALPH_BASE_BRANCH:-develop}"

git -C "$ROOT_DIR" fetch --quiet origin "$BASE_BRANCH"

# lane:runner pairs
LANES="server:max client:ccs"

for pair in $LANES; do
	lane="${pair%%:*}"
	dir="$(dirname "$ROOT_DIR")/${REPO_NAME}-${lane}"
	branch="lane/${lane}"
	if [ -d "$dir" ]; then
		echo "• Worktree for $lane exists: $dir"
	else
		git -C "$ROOT_DIR" worktree add -B "$branch" "$dir" "origin/$BASE_BRANCH" >/dev/null
		echo "• Created worktree for $lane: $dir ($branch)"
	fi
	# Copy local env (Jev key etc.) if present; never committed.
	if [ -f "$ROOT_DIR/.env" ] && [ ! -f "$dir/.env" ]; then
		cp "$ROOT_DIR/.env" "$dir/.env"
		echo "  copied .env"
	fi
done

echo ""
echo "Run one per terminal:"
for pair in $LANES; do
	lane="${pair%%:*}"
	runner="${pair##*:}"
	dir="$(dirname "$ROOT_DIR")/${REPO_NAME}-${lane}"
	cmd="cd '$dir' && RALPH_LANE=$lane ./scripts/ralph.sh $runner $PRD_ISSUE $MAX_ITER"
	echo "  [$lane] $cmd"
	if [ "${RALPH_LANES_RUN:-0}" = "1" ] && command -v osascript >/dev/null 2>&1; then
		osascript -e "tell application \"Terminal\" to do script \"$cmd\"" >/dev/null
	fi
done
echo ""
echo "Human-in-the-loop instead: replace ./scripts/ralph.sh … with ./scripts/ralph-start.sh <runner> <lane>"
