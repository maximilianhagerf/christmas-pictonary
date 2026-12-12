#!/usr/bin/env bash
# ralph.sh — AFK Ralph loop using GitHub Issues as task source
# Usage: [RALPH_LANE=server|client] ./scripts/ralph.sh [runner] <prd-issue-number> [iterations]
#   runner: max (default) | ccs | pi | pi:<provider>/<model> — see ralph-runner.sh
# Example: ./scripts/ralph.sh pi 1 10
#
# Works only on children of the PRD (see ralph-next.sh for selection rules).
# If an iteration leaves its issue open, the issue is retried once; a second
# failure on the same issue stops the loop. A 5-hour usage limit is waited out
# inside the iteration (see ralph-runner.sh); any other usage limit stops it (exit 6).
# With RALPH_LANE set, "every issue blocked" usually means waiting on the other lane: the loop
# polls every RALPH_LANE_POLL seconds (default 60) for up to RALPH_LANE_WAIT (default 1800) instead of stopping.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=ralph-runner.sh
source "$SCRIPT_DIR/ralph-runner.sh"

RUNNER="${RALPH_RUNNER:-}"
if ralph_is_runner "${1:-}"; then
	RUNNER="$1"
	shift
fi
# No runner given: ask on a terminal, else default to max.
if [ -z "$RUNNER" ]; then
	if [ -t 0 ] && [ -t 1 ]; then ralph_choose_runner; else RUNNER="$RALPH_DEFAULT_RUNNER"; fi
fi
PRD_ISSUE="${1:-}"
MAX_ITERATIONS="${2:-20}"

if ! [[ "$PRD_ISSUE" =~ ^[0-9]+$ ]]; then
	echo "Usage: $0 [$RALPH_RUNNER_USAGE] <prd-issue-number> [max-iterations]"
	exit 1
fi
ralph_check_runner "$RUNNER"

REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"

echo "Ralph loop starting — PRD: issue #$PRD_ISSUE, max iterations: $MAX_ITERATIONS"
echo "Repository: $REPO"
echo "Runner: $RUNNER"
echo ""

FAILED_ISSUE=""
LANE_POLL="${RALPH_LANE_POLL:-60}"
LANE_WAIT="${RALPH_LANE_WAIT:-1800}"
WAITED=0
[ -n "${RALPH_LANE:-}" ] && echo "Lane: $RALPH_LANE"

for ((i = 1; i <= MAX_ITERATIONS; i++)); do
	echo "━━━ Iteration $i / $MAX_ITERATIONS ━━━"

	set +e
	result="$("$SCRIPT_DIR/ralph-once.sh" "$RUNNER" "$PRD_ISSUE" 2>&1 | tee /dev/stderr)"
	rc=$?
	set -e

	ISSUE="$(echo "$result" | sed -n 's/^→ Working on issue #\([0-9]*\):.*/\1/p' | head -1)"

	case "$rc" in
	0)
		FAILED_ISSUE=""
		WAITED=0
		;;
	2)
		echo "PRD complete after $((i - 1)) iterations."
		exit 0
		;;
	3)
		if [ -n "${RALPH_LANE:-}" ] && [ "$WAITED" -lt "$LANE_WAIT" ]; then
			echo "⏸ Lane $RALPH_LANE blocked on the other lane. Checking again in ${LANE_POLL}s (waited ${WAITED}s / ${LANE_WAIT}s)."
			sleep "$LANE_POLL"
			WAITED=$((WAITED + LANE_POLL))
			i=$((i - 1)) # waiting doesn't use up an iteration
			continue
		fi
		echo "✗ Stuck on blocked issues. Stopping."
		exit 3
		;;
	4)
		if [ -n "$ISSUE" ] && [ "$ISSUE" = "$FAILED_ISSUE" ]; then
			echo "✗ Issue #$ISSUE still open after a retry. Stopping."
			exit 4
		fi
		FAILED_ISSUE="$ISSUE"
		echo "↻ Issue #$ISSUE left open. Retrying once."
		;;
	6)
		echo "✗ Usage limit Ralph doesn't wait for (see above). Stopping."
		exit 6
		;;
	*)
		echo "✗ ralph-once.sh failed (exit $rc). Stopping."
		exit "$rc"
		;;
	esac

	echo ""
done

echo "Reached max iterations ($MAX_ITERATIONS)."
if NEXT="$(REPO="$REPO" RALPH_DRY_RUN=1 "$SCRIPT_DIR/ralph-next.sh" "$PRD_ISSUE")"; then
	echo "Next up: $(echo "$NEXT" | jq -r '"#\(.number) \(.title)"')"
fi
