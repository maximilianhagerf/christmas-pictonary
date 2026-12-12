#!/usr/bin/env bash
# ralph-once.sh — single Ralph iteration using GitHub Issues as task source
# Usage: [RALPH_LANE=server|client] ./scripts/ralph-once.sh [runner] <prd-issue-number>
#   runner: max (default) | ccs | pi | pi:<provider>/<model> — see ralph-runner.sh
#
# Exit codes:
#   0  issue implemented and closed
#   2  PRD complete for the agent (prints <promise>COMPLETE</promise>)
#   3  stuck: remaining agent issues all blocked
#   4  agent finished but the issue is still open
#   6  usage limit it won't wait for (not the 5-hour limit; the 5-hour one is waited out
#      and the same session resumed, see ralph-runner.sh)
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

if ! [[ "$PRD_ISSUE" =~ ^[0-9]+$ ]]; then
	echo "Usage: $0 [$RALPH_RUNNER_USAGE] <prd-issue-number>"
	exit 1
fi
ralph_check_runner "$RUNNER"

REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"

# ─── main ───────────────────────────────────────────────────────────────────

# Pick the next issue via ralph-next.sh (single source of selection logic)
set +e
NEXT_ISSUE="$(REPO="$REPO" "$SCRIPT_DIR/ralph-next.sh" "$PRD_ISSUE")"
next_rc=$?
set -e
case "$next_rc" in
0) ;;
2)
	echo "<promise>COMPLETE</promise>"
	exit 2
	;;
*) exit "$next_rc" ;;
esac

ISSUE_NUMBER="$(echo "$NEXT_ISSUE" | jq -r '.number')"
ISSUE_TITLE="$(echo "$NEXT_ISSUE" | jq -r '.title')"
ISSUE_BODY="$(gh issue view "$ISSUE_NUMBER" --repo "$REPO" --json body -q '.body')"

ROOT_DIR="$(dirname "$SCRIPT_DIR")"
APP_NAME="Christmas Pictionary vs Jev"
LANE="${RALPH_LANE:-}"
BASE_BRANCH="${RALPH_BASE_BRANCH:-develop}"

# Two layouts:
#   shared folder: both lanes run in this checkout on $BASE_BRANCH (default). Each lane owns its
#                  directories (see lane_paths); agents stage only those and never rebase/stash/reset.
#   worktree:      lane runs in its own git worktree on another branch (ralph-lanes.sh); rebase
#                  onto origin/$BASE_BRANCH before each issue.
CUR_BRANCH="$(git -C "$ROOT_DIR" branch --show-current)"
SHARED_TREE=0
[ -n "$LANE" ] && [ "$CUR_BRANCH" = "$BASE_BRANCH" ] && SHARED_TREE=1

# Paths each lane may stage (shared folder mode).
lane_paths() {
	case "$1" in
	server) echo "server/ shared/ package.json bun.lock tsconfig*.json biome.json* Dockerfile fly.toml .dockerignore .gitignore .env.example README.md CLAUDE.md CONTEXT.md" ;;
	client) echo "client/ bun.lock" ;;
	esac
}

if [ -n "$LANE" ] && [ "$SHARED_TREE" = "0" ]; then
	git -C "$ROOT_DIR" fetch --quiet origin "$BASE_BRANCH"
	git -C "$ROOT_DIR" rebase --quiet "origin/$BASE_BRANCH" || {
		echo "✗ Could not rebase onto origin/$BASE_BRANCH. Fix the worktree by hand." >&2
		exit 1
	}
fi

echo "→ Working on issue #$ISSUE_NUMBER: $ISSUE_TITLE  [runner: $RUNNER${LANE:+, lane: $LANE}]"
DELEGATE_CMD="$(ralph_delegate_cmd "$RUNNER")"
# Built outside the heredoc: bash 3.2 (macOS) can't parse quotes inside ${var:+...} there.
LANE_NOTE=""
GIT_STEPS="git fetch origin ${BASE_BRANCH} && git rebase origin/${BASE_BRANCH} && git push origin HEAD:${BASE_BRANCH}
   Re-run \`bun run check\` after the rebase if it pulled in new commits. If the push is rejected, repeat. If the rebase conflicts, resolve it keeping both sides' intent, then continue."
COMMIT_STEP="Commit with a conventional commit message using the /caveman-commit skill."
if [ -n "$LANE" ]; then
	LANE_NOTE="You are the **${LANE}** lane. Another agent works the other lane in parallel. Changes to the shared contract (shared/) and root config belong to the server lane unless this issue says otherwise. Repo layout: server/ (Bun server, engine, Jev client, tests, sketch test script), client/ (Vite + React + Tailwind app), shared/ (contract: arktype schemas, types, word list, avatars), scripts/ (Ralph loop, do not edit)."
fi
if [ "$SHARED_TREE" = "1" ]; then
	PATHS="$(lane_paths "$LANE")"
	LANE_NOTE="${LANE_NOTE}

**Shared working folder.** The other lane's agent edits files in THIS SAME folder at the same time. Rules:
- Edit only your lane's paths: ${PATHS}. If you truly need a change elsewhere (e.g. shared/ from the client lane), make the smallest change and say so in the commit message.
- NEVER run git add -A, git add ., git commit -a, git stash, git reset, git checkout -- <file>, git restore, git clean, git rebase or git pull. They would capture or destroy the other agent's uncommitted work.
- Uncommitted changes outside your paths are the other agent's work in progress: leave them alone, and do not be confused by them in git status or failing checks.
- If \`bun run check\` fails only because of the other lane's half-finished files, note it in the issue and commit your own green work anyway.
- If .git/index.lock exists, wait 5 seconds and retry."
	COMMIT_STEP="Stage ONLY your own files by explicit path (git add <path> ...), then commit with a conventional commit message using the /caveman-commit skill."
	GIT_STEPS="git push origin ${BASE_BRANCH}
   If the push is rejected because the remote has new commits, run: git fetch origin ${BASE_BRANCH} && git merge --no-edit origin/${BASE_BRANCH} and push again. Never rebase or stash here."
fi
# read -d '' instead of "$(cat <<…)": bash 3.2 (macOS) misparses quotes in a heredoc inside $( ).
IFS= read -r -d '' PROMPT <<PROMPT || true
You are working on the ${APP_NAME} codebase (hackathon, tight time box). Implement the following GitHub issue fully.
Parent PRD: issue #${PRD_ISSUE} (read it with \`gh issue view ${PRD_ISSUE} --repo ${REPO}\` when you need context).
${LANE_NOTE}

## Issue #${ISSUE_NUMBER}: ${ISSUE_TITLE}

${ISSUE_BODY}

## Instructions

1. Read CLAUDE.md and CONTEXT.md if they exist before making any changes.
2. Implement the issue fully, following the PRD and project conventions, using the /caveman skill.
3. As you complete each acceptance criterion, update the issue body to check it off:
   gh issue edit ${ISSUE_NUMBER} --repo ${REPO} --body "<updated body with - [x] for completed items>"
4. Run \`bun run check\` (lint, typecheck, tests) if the script exists and fix every error before committing.
5. ${COMMIT_STEP}
6. Publish the work to the shared branch:
   ${GIT_STEPS}
7. When ALL acceptance criteria are checked off and the push succeeded, close the issue:
   gh issue close ${ISSUE_NUMBER} --repo ${REPO}
8. If the issue is already done or not applicable, close it with a comment.
9. Document any new public functions, components, or modules you create.

## Delegation

You can delegate self-contained sub-tasks to a sub-agent by running this via Bash:
  ${DELEGATE_CMD}

Use this for focused, parallelisable work: generating a component, writing a schema, drafting a test file, etc. Delegate only when the sub-task is fully self-contained and its output can be reviewed before use. Do not delegate the entire issue.

ONLY IMPLEMENT THIS ONE ISSUE. Do not start on any other issues.
PROMPT

ralph_run "$RUNNER" "ralph #${ISSUE_NUMBER}" "$PROMPT"

STATE="$(gh issue view "$ISSUE_NUMBER" --repo "$REPO" --json state -q '.state')"
if [ "$STATE" != "CLOSED" ]; then
	echo "✗ Issue #$ISSUE_NUMBER still open after this iteration."
	exit 4
fi
echo "✓ Issue #$ISSUE_NUMBER closed."
