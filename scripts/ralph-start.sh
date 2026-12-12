#!/usr/bin/env bash
# ralph-start.sh — interactive launcher for the Ralph loop
# Picks a PRD issue (labelled `prd`, the newest preselected), optionally waits for a start time,
# and runs the loop. With a Claude runner it first checks the usage limit: if the 5-hour limit is
# already hit, the start time defaults to its reset + RALPH_RESET_BUFFER, and earlier times are
# moved to it. Any other limit already hit stops here (exit 6).
# Usage: ./scripts/ralph-start.sh [runner] [lane]
#   lane: server | client | all (default: ask; env RALPH_LANE also works). See ralph-lanes.sh.
#   runner: max (default) | ccs | pi | pi:<provider>/<model> — see ralph-runner.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=ralph-runner.sh
source "$SCRIPT_DIR/ralph-runner.sh"

RUNNER="${RALPH_RUNNER:-}"
if [ -n "${1:-}" ]; then
	if ! ralph_is_runner "$1"; then
		echo "Usage: $0 [$RALPH_RUNNER_USAGE] [server|client|all]" >&2
		exit 1
	fi
	RUNNER="$1"
fi
[ -n "$RUNNER" ] || ralph_choose_runner
ralph_check_runner "$RUNNER"

LANE="${2:-${RALPH_LANE:-}}"
if [ -z "$LANE" ]; then
	read -rp "Lane (server / client / all) [all]: " LANE
	LANE="${LANE:-all}"
fi
case "$LANE" in
server | client) export RALPH_LANE="$LANE" ;;
all) unset RALPH_LANE ;;
*)
	echo "✗ Unknown lane '$LANE' (expected server, client or all)." >&2
	exit 1
	;;
esac

REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"

echo "╔══════════════════════════════════════╗"
echo "║           Ralph Loop               ║"
echo "╚══════════════════════════════════════╝"
echo "  Runner: $RUNNER"
echo "  Lane:   $LANE"
echo ""

# 1. List open PRDs (issues labelled `prd`) with child counts, let user pick one
echo "▶ Open PRDs:"
echo ""
gh issue list --repo "$REPO" --state open --limit 500 --json number,title,labels,body \
	--jq '
		def parent:
			(.body // "")
			| [match("(?m)^##\\s*Parent\\s*\\n+\\s*#(\\d+)").captures[0].string]
			| first;
		. as $all
		| .[]
		| select(.labels | map(.name) | index("prd"))
		| (.number | tostring) as $n
		| [$all[] | select(parent == $n)] as $kids
		| ($kids | map(select((.labels | map(.name) | index("ready-for-agent")) and (.title | test("HITL") | not))) | length) as $agent
		| "  #\(.number)  \(.title)  — \($agent) agent / \(($kids | length) - $agent) other open"
	'
echo ""

LATEST_PRD="$(gh issue list --repo "$REPO" --state open --label prd --limit 500 --json number \
	--jq 'map(.number) | max // empty')"
read -rp "Enter the PRD issue number${LATEST_PRD:+ [$LATEST_PRD]}: " PRD_ISSUE
PRD_ISSUE="${PRD_ISSUE:-$LATEST_PRD}"

# Validate input
if ! [[ "$PRD_ISSUE" =~ ^[0-9]+$ ]]; then
	echo "✗ Invalid issue number."
	exit 1
fi

PRD_INFO="$(gh issue view "$PRD_ISSUE" --repo "$REPO" --json title,labels)"
if ! echo "$PRD_INFO" | jq -e '.labels | map(.name) | index("prd")' >/dev/null; then
	echo "✗ Issue #$PRD_ISSUE is not labelled \`prd\`."
	exit 1
fi
PRD_TITLE="$(echo "$PRD_INFO" | jq -r '.title')"
echo ""
echo "  PRD: #$PRD_ISSUE — $PRD_TITLE"
echo ""

# 3. Ask for iteration limit
read -rp "Max iterations [20]: " MAX_ITER
MAX_ITER="${MAX_ITER:-20}"

# 4. Ask for mode
echo ""
echo "  Modes:"
echo "    1) Human-in-the-loop  — run one issue at a time, you confirm each"
echo "    2) AFK                — run all issues unattended"
echo ""
read -rp "Mode [1]: " MODE
MODE="${MODE:-1}"

# 5. Usage limit now (Claude runners): a 5-hour limit sets the earliest start, any other stops here.
EARLIEST=""
read -r L_STATUS L_TYPE L_RESET <<<"$(ralph_limit_probe "$RUNNER")"
if [ "$L_STATUS" = "rejected" ]; then
	if [ "$L_TYPE" = "five_hour" ] && [[ "$L_RESET" =~ ^[0-9]+$ ]]; then
		EARLIEST=$((L_RESET + RALPH_RESET_BUFFER))
		echo ""
		echo "  5-hour usage limit reached. Resets $(ralph_fmt_time "$L_RESET")."
	elif [ "$L_TYPE" != "five_hour" ] && [ "$L_TYPE" != "-" ]; then
		WHEN="unknown"
		[[ "$L_RESET" =~ ^[0-9]+$ ]] && WHEN="$(ralph_fmt_time "$L_RESET")"
		echo "✗ ${L_TYPE} usage limit reached (resets ${WHEN}). Ralph only waits out the 5-hour limit."
		exit 6
	fi
fi

# 6. Optional start time (24h HH:MM). A time already past means tomorrow.
echo ""
if [ -n "$EARLIEST" ]; then
	read -rp "Start at (24h HH:MM or now) [$(ralph_fmt_time "$EARLIEST")]: " START_AT
else
	read -rp "Start at (24h HH:MM, blank = now): " START_AT
fi
NOW="$(date +%s)"
TARGET=""
case "$START_AT" in
"") TARGET="${EARLIEST:-}" ;;
now) TARGET="$NOW" ;;
*)
	if ! [[ "$START_AT" =~ ^([01]?[0-9]|2[0-3]):[0-5][0-9]$ ]]; then
		echo "✗ Invalid time '$START_AT' (expected e.g. 23:30)."
		exit 1
	fi
	TODAY="$(date +%Y-%m-%d)"
	# BSD date (macOS) first, GNU date fallback.
	TARGET="$(date -j -f "%Y-%m-%d %H:%M:%S" "$TODAY $START_AT:00" +%s 2>/dev/null ||
		date -d "$TODAY $START_AT" +%s)"
	[ "$TARGET" -gt "$NOW" ] || TARGET=$((TARGET + 86400))
	;;
esac
if [ -n "$EARLIEST" ] && [ -n "$TARGET" ] && [ "$TARGET" -lt "$EARLIEST" ]; then
	echo "  The limit resets $(ralph_fmt_time "$L_RESET"). Starting $(ralph_fmt_time "$EARLIEST") instead."
	TARGET="$EARLIEST"
fi
if [ -n "$TARGET" ] && [ "$TARGET" -gt "$(date +%s)" ]; then
	echo "  Waiting until $(ralph_fmt_time "$TARGET"). Ctrl-C to cancel."
	ralph_sleep_until "$TARGET"
	echo "  Starting ($(date +%H:%M))."
fi

echo ""

if [ "$MODE" = "1" ]; then
	echo "▶ Human-in-the-loop mode. Running ralph-once.sh. Press Ctrl-C to stop."
	echo ""
	while true; do
		set +e
		"$SCRIPT_DIR/ralph-once.sh" "$RUNNER" "$PRD_ISSUE"
		rc=$?
		set -e

		case "$rc" in
		0) ;;
		2)
			echo "PRD done for the agent."
			break
			;;
		3)
			echo "Stuck on blocked issues. Stopped."
			break
			;;
		4) echo "Issue left open. Next run retries it." ;;
		6)
			echo "Usage limit Ralph doesn't wait for (see above). Stopped."
			break
			;;
		*)
			echo "✗ ralph-once.sh failed (exit $rc). Stopped."
			break
			;;
		esac

		echo ""
		read -rp "Run next issue? [Y/n]: " CONT
		CONT="${CONT:-Y}"
		if [[ "$CONT" =~ ^[Nn] ]]; then
			echo "Stopped."
			break
		fi
	done
else
	echo "▶ AFK mode. Running up to $MAX_ITER iterations."
	echo ""
	"$SCRIPT_DIR/ralph.sh" "$RUNNER" "$PRD_ISSUE" "$MAX_ITER"
fi
