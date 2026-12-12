#!/usr/bin/env bash
# ralph-next.sh — pick the next issue the Ralph loop should work on for a PRD.
# Single source of truth for issue selection. Used by ralph-once.sh / ralph.sh / ralph-start.sh.
#
# Usage: ./scripts/ralph-next.sh <prd-issue-number>
#
# An issue belongs to the PRD when its body has a "## Parent" section naming #<prd>.
# It is pickable when it:
#   - has the `ready-for-agent` label
#   - has no "HITL" in its title
#   - has no open issue listed under its "## Blocked by" section
#   - when RALPH_LANE is set (e.g. server / client): has the `lane:$RALPH_LANE` label
#     (two loops on different lanes never pick the same issue; blockers still span lanes)
#
# Exit codes:
#   0  next issue printed to stdout as JSON: {"number":N,"title":"..."}
#   2  PRD done for the agent: no pickable or blocked agent issues left.
#      If the PRD has no open children at all, the PRD is closed.
#   3  stuck: agent issues remain but every one is blocked
#   1  usage / other error
# Diagnostics go to stderr. Set RALPH_DRY_RUN=1 to never close the PRD.
set -euo pipefail

PRD_ISSUE="${1:-}"
if ! [[ "$PRD_ISSUE" =~ ^[0-9]+$ ]]; then
	echo "Usage: $0 <prd-issue-number>" >&2
	exit 1
fi

REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"

OPEN_ISSUES="$(gh issue list \
	--repo "$REPO" \
	--state open \
	--limit 500 \
	--json number,title,labels,body)"

# One entry per open child of the PRD:
# {number, title, agent: bool, open_blockers: [N...]}
LANE="${RALPH_LANE:-}"

CHILDREN="$(echo "$OPEN_ISSUES" | jq --argjson prd "$PRD_ISSUE" --arg lane "$LANE" '
	def parent:
		(.body // "")
		| [match("(?m)^##\\s*Parent\\s*\\n+\\s*#(\\d+)").captures[0].string]
		| first
		| if . then tonumber else null end;
	def blockers:
		(.body // "")
		| (split("## Blocked by")[1] // "")
		| split("\n## ")[0]
		| [scan("#(\\d+)") | .[0] | tonumber];
	[.[].number] as $open
	| [ .[]
		| select(parent == $prd)
		| {
			number,
			title,
			agent: ((.labels | map(.name) | index("ready-for-agent")) != null
				and (.title | test("HITL") | not)
				and ($lane == "" or ((.labels | map(.name) | index("lane:" + $lane)) != null))),
			open_blockers: [blockers[] | select(IN($open[]))]
		}
	]
	| sort_by(.number)
')"

NEXT="$(echo "$CHILDREN" | jq -c '[.[] | select(.agent and (.open_blockers | length == 0))] | first')"

if [ "$NEXT" != "null" ]; then
	echo "$NEXT" | jq -c '{number, title}'
	exit 0
fi

BLOCKED="$(echo "$CHILDREN" | jq -r '.[] | select(.agent) | "  #\(.number) \(.title)  (blocked by: \(.open_blockers | map("#\(.)") | join(", ")))"')"
if [ -n "$BLOCKED" ]; then
	echo "✗ Stuck: every remaining agent issue for PRD #$PRD_ISSUE${LANE:+ in lane $LANE} is blocked:" >&2
	echo "$BLOCKED" >&2
	exit 3
fi

OTHER="$(echo "$CHILDREN" | jq -r '.[] | "  #\(.number) \(.title)"')"
if [ -n "$OTHER" ]; then
	echo "✓ No agent issues left for PRD #$PRD_ISSUE${LANE:+ in lane $LANE}. Remaining for a human or the other lane:" >&2
	echo "$OTHER" >&2
else
	echo "✓ All children of PRD #$PRD_ISSUE closed. Closing PRD." >&2
	[ "${RALPH_DRY_RUN:-0}" = "1" ] && { echo "  (dry run: not closing)" >&2; exit 2; }
	gh issue close "$PRD_ISSUE" --repo "$REPO" \
		--comment "All child issues closed. Closed by the Ralph loop." >&2
fi
exit 2
