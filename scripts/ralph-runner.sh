#!/usr/bin/env bash
# ralph-runner.sh — agent runner abstraction for the Ralph scripts. Source it, don't execute.
#
# Runners (first CLI param of ralph-once.sh / ralph.sh / ralph-start.sh):
#   max   Claude Code via `ccs max` (default)
#   ccs   Claude Code via `ccs $CCS_PROFILE` (profile defaults to "paola")
#   pi    pi harness, headless (`pi -p`), uses pi's configured default provider/model
#   pi:<provider>/<model>   pi pinned to a provider+model, e.g. pi:github-copilot/claude-sonnet-5.5
#                           (same model id can exist on several providers; run `pi --list-models`)
#
# Env:
#   RALPH_RUNNER    default runner when none is passed (default: max)
#   CCS_PROFILE     profile for the ccs runner (default: paola)
#   RALPH_PI_MODEL  "<provider>/<model>" for plain `pi` runner (same as pi:<provider>/<model>)
#   RALPH_PI_ARGS   extra flags for the pi runner, e.g. "--model sonnet --thinking high"
#   Usage-limit waits (Claude runners), in seconds; lower them to try the wait with a fake `ccs`:
#   RALPH_RESET_BUFFER  wait this long after the 5-hour limit's reset time (default: 120)
#   RALPH_POLL          clock poll interval while waiting (default: 30)
#   RALPH_PROBE_EVERY   re-check interval when the reset time is unknown (default: 900)
#   RALPH_PROBE_MAX     give up after this long when the reset time stays unknown (default: 21600)
#
# Usage limits (max / ccs runners): each run streams JSON (`--output-format stream-json`), shows one
# line per tool call, and keeps the raw stream in $TMPDIR/ralph-logs/. When the run stops on the
# 5-hour limit, ralph_run waits until it resets (+ RALPH_RESET_BUFFER) and resumes the same session
# (`--resume`). Any other limit (weekly) makes it return 6 instead. pi runs are not watched.
#
# Provides:
#   ralph_is_runner <word>        true if <word> names a known runner (incl. pi:<provider>/<model>)
#   ralph_check_runner <runner>   exit 1 unless runner is valid and its binary is on PATH
#   ralph_choose_runner           interactive menu; sets RUNNER (max / ccs / pi / pi:<provider>/<model>)
#   ralph_run <runner> <name> <prompt>   run the prompt headless to completion
#                                 (returns 6 on a usage limit it won't wait for)
#   ralph_delegate_cmd <runner>   shell snippet an agent can use to delegate sub-tasks
#   ralph_limit_probe <runner>    "<status> <rateLimitType> <resetsAt>" from one tiny request
#                                 (empty for pi or when it can't tell)
#   ralph_fmt_time <epoch>        HH:MM (with weekday if not today)
#   ralph_sleep_until <epoch>     wait for the wall clock, keeping the Mac awake meanwhile

RALPH_RUNNERS="max ccs pi"
RALPH_RUNNER_USAGE="max|ccs|pi|pi:<provider>/<model>"
RALPH_DEFAULT_RUNNER="max"
CCS_PROFILE="${CCS_PROFILE:-paola}"
RALPH_RESET_BUFFER="${RALPH_RESET_BUFFER:-120}"
RALPH_POLL="${RALPH_POLL:-30}"
RALPH_PROBE_EVERY="${RALPH_PROBE_EVERY:-900}"
RALPH_PROBE_MAX="${RALPH_PROBE_MAX:-21600}"
RALPH_LOG_DIR="${TMPDIR:-/tmp}"
RALPH_LOG_DIR="${RALPH_LOG_DIR%/}/ralph-logs"

ralph_is_runner() {
	local r
	for r in $RALPH_RUNNERS; do
		[ "${1:-}" = "$r" ] && return 0
	done
	[[ "${1:-}" == pi:* ]]
}

# Model spec ("provider/model") for a pi runner; empty = pi's default. Always provider-qualified
# so a model that exists on several providers can't fall back to the wrong one.
ralph_pi_model() {
	if [[ "$1" == pi:* ]]; then
		echo "${1#pi:}"
	else
		echo "${RALPH_PI_MODEL:-}"
	fi
}

# Flags selecting the pi model, for use in commands.
ralph_pi_model_flags() {
	local m
	m="$(ralph_pi_model "$1")"
	[ -n "$m" ] && echo "--model $m"
	return 0
}

ralph_check_runner() {
	local bin="${1%%:*}"
	[ "$bin" = "max" ] && bin="ccs"
	if ! command -v "$bin" >/dev/null 2>&1; then
		echo "✗ Runner '$bin' not found on PATH." >&2
		exit 1
	fi
	if [ "$bin" = "pi" ]; then
		local m
		m="$(ralph_pi_model "$1")"
		if [ -n "$m" ] && [[ "$m" != */* ]]; then
			echo "✗ pi model '$m' must be <provider>/<model>. See: pi --list-models" >&2
			exit 1
		fi
	fi
}

# Interactive runner menu. Sets RUNNER. Needs a terminal.
ralph_choose_runner() {
	local choice provider model
	echo "Choose a runner:" >&2
	echo "  1) ccs max" >&2
	echo "  2) ccs ${CCS_PROFILE}" >&2
	echo "  3) pi (default provider/model from pi settings)" >&2
	echo "  4) pi — pick provider and model" >&2
	read -rp "Runner [1]: " choice
	case "${choice:-1}" in
	1) RUNNER="max" ;;
	2) RUNNER="ccs" ;;
	3) RUNNER="pi" ;;
	4)
		ralph_check_runner pi
		local providers models
		providers="$(pi --list-models 2>/dev/null | awk 'NR>1 {print $1}' | sort -u)"
		[ -n "$providers" ] || { echo "✗ No pi providers found." >&2; exit 1; }
		PS3="Provider #: "
		select provider in $providers; do
			[ -n "$provider" ] && break
		done
		models="$(pi --list-models 2>/dev/null | awk -v p="$provider" 'NR>1 && $1 == p {print $2}')"
		PS3="Model #: "
		select model in $models; do
			[ -n "$model" ] && break
		done
		RUNNER="pi:${provider}/${model}"
		;;
	*)
		echo "✗ Invalid choice." >&2
		exit 1
		;;
	esac
	echo "  Runner: $RUNNER" >&2
}

# ccs profile behind a Claude runner (max / ccs).
ralph_ccs_profile() {
	case "$1" in
	max) echo "max" ;;
	*) echo "$CCS_PROFILE" ;;
	esac
}

ralph_fmt_time() {
	local fmt="%H:%M"
	[ "$(date -r "$1" +%F 2>/dev/null || date -d "@$1" +%F)" = "$(date +%F)" ] || fmt="%a %H:%M"
	date -r "$1" "+$fmt" 2>/dev/null || date -d "@$1" "+$fmt"
}

# Wait for a wall-clock time. During a wait nothing else holds the Mac awake (a Claude run does
# that itself), so caffeinate (macOS) stops idle sleep until the wait ends; -w $$ ends it on Ctrl-C.
# Poll the clock instead of one long sleep: sleep pauses while the machine sleeps.
ralph_sleep_until() {
	local awake=""
	if command -v caffeinate >/dev/null 2>&1; then
		caffeinate -i -w $$ >/dev/null 2>&1 &
		awake=$!
	fi
	while [ "$(date +%s)" -lt "$1" ]; do sleep "$RALPH_POLL"; done
	[ -z "$awake" ] || kill "$awake" 2>/dev/null || true
}

ralph_limit_probe() {
	case "$1" in max | ccs) ;; *) return 0 ;; esac
	ccs "$(ralph_ccs_profile "$1")" -p "Reply with just: ok" --model haiku --no-session-persistence \
		--output-format stream-json --verbose </dev/null 2>/dev/null |
		jq -R -r 'fromjson? | select(.type == "rate_limit_event") | .rate_limit_info
			| "\(.status // "-") \(.rateLimitType // "-") \(.resetsAt // "-")"' |
		tail -1 || true
}

# Stream-json → one line per tool call / agent message, cut to 120 chars, then the final result.
# ccs prints a few plain-text lines of its own: fromjson? skips them.
# shellcheck disable=SC2016 # jq program, not shell
RALPH_JQ_SHOW='
	def one: tostring | gsub("\\s+"; " ") | .[0:120];
	fromjson?
	| if .type == "assistant" then
		.message.content[]?
		| if .type == "text" then "  · " + .text | one
		elif .type == "tool_use" then
			"  → " + .name + ": " + ((.input.command // .input.file_path // .input.pattern
				// .input.description // .input.skill // .input.url // .input) | tostring) | one
		else empty end
	elif .type == "result" then "\n" + (.result // ("(" + (.subtype // "no result") + ")"))
	else empty end'

# "<limited 0|1> <rateLimitType|-> <resetsAt|->" for one run's stream file. Limited = the run did
# not succeed and the last rate_limit_event was rejected (or the result reads as a usage limit).
ralph_limit_state() {
	jq -R -r -s '
		[split("\n")[] | fromjson?] as $ev
		| ([$ev[] | select(.type == "rate_limit_event") | .rate_limit_info] | last) as $rl
		| ([$ev[] | select(.type == "result")] | last) as $res
		| if ($res.subtype // "") == "success" and ($res.is_error // false) == false then "0 - -"
		elif ($rl.status // "") == "rejected" then "1 \($rl.rateLimitType // "-") \($rl.resetsAt // "-")"
		elif (($res.result // "") | test("usage limit|limit reached|hit your limit"; "i")) then "1 - -"
		else "0 - -" end' "$1"
}

# Wait out a usage limit. Returns 0 to resume, 6 to stop (not the 5-hour limit, or unknown too long).
ralph_wait_for_reset() {
	local runner="$1" type="$2" reset="$3" status now at deadline
	deadline=$(($(date +%s) + RALPH_PROBE_MAX))
	while true; do
		now="$(date +%s)"
		if [ "$type" = "five_hour" ] && [[ "$reset" =~ ^[0-9]+$ ]]; then
			at=$((reset + RALPH_RESET_BUFFER))
			[ "$at" -ge $((now + RALPH_RESET_BUFFER)) ] || at=$((now + RALPH_RESET_BUFFER))
			echo "⏸ 5-hour usage limit reached. Resets $(ralph_fmt_time "$reset"), resuming at $(ralph_fmt_time "$at"). Ctrl-C to stop."
			ralph_sleep_until "$at"
			echo "▶ Resuming ($(date +%H:%M))."
			return 0
		fi
		if [ "$type" != "-" ]; then
			local when="unknown"
			[[ "$reset" =~ ^[0-9]+$ ]] && when="$(ralph_fmt_time "$reset")"
			echo "✗ ${type} usage limit reached (resets ${when}). Ralph only waits out the 5-hour limit." >&2
			return 6
		fi
		if [ "$now" -ge "$deadline" ]; then
			echo "✗ Still usage-limited after $((RALPH_PROBE_MAX / 3600))h with no reset time. Stopping." >&2
			return 6
		fi
		echo "⏸ Usage limit reached, reset time unknown. Checking again at $(ralph_fmt_time $((now + RALPH_PROBE_EVERY)))."
		ralph_sleep_until $((now + RALPH_PROBE_EVERY))
		read -r status type reset <<<"$(ralph_limit_probe "$runner")"
		if [ -n "$status" ] && [ "$status" != "rejected" ]; then
			echo "▶ Limit lifted. Resuming ($(date +%H:%M))."
			return 0
		fi
		[ "$status" = "rejected" ] || type="-"
	done
}

# Claude run with a fixed session id: on a usage limit, wait and resume that session.
ralph_run_claude() {
	local runner="$1" name="$2" prompt="$3" profile sid log part rc limited type reset
	profile="$(ralph_ccs_profile "$runner")"
	sid="$(uuidgen | tr '[:upper:]' '[:lower:]')"
	mkdir -p "$RALPH_LOG_DIR"
	log="$RALPH_LOG_DIR/$(echo "$name" | tr -cs 'A-Za-z0-9_-' '-')$(date +%Y%m%d-%H%M%S).jsonl"
	part="$log.part"
	echo "  Session: $sid  Log: $log"
	local args=(--session-id "$sid" -p "$prompt")
	while true; do
		# Exit code via a file: the pipeline's own status is jq's.
		{ ccs "$profile" --permission-mode bypassPermissions --output-format stream-json --verbose "${args[@]}" \
			&& echo 0 >"$part.rc" || echo $? >"$part.rc"; } |
			tee "$part" | jq -R -r --unbuffered "$RALPH_JQ_SHOW"
		rc="$(cat "$part.rc")"
		cat "$part" >>"$log"
		read -r limited type reset <<<"$(ralph_limit_state "$part")"
		rm -f "$part" "$part.rc"
		[ "$limited" = "1" ] || return "$rc"
		ralph_wait_for_reset "$runner" "$type" "$reset" || return 6
		args=(--resume "$sid" -p "The usage limit has reset. Continue where you left off.")
	done
}

ralph_run() {
	local runner="$1" name="$2" prompt="$3"
	case "$runner" in
	max | ccs)
		ralph_run_claude "$runner" "$name" "$prompt"
		;;
	pi | pi:*)
		# shellcheck disable=SC2046,SC2086 # flags are intentionally word-split
		pi -p --name "$name" $(ralph_pi_model_flags "$runner") ${RALPH_PI_ARGS:-} -- "$prompt"
		;;
	*)
		echo "✗ Unknown runner '$runner' (expected: $RALPH_RUNNER_USAGE)." >&2
		return 1
		;;
	esac
}

ralph_delegate_cmd() {
	case "$1" in
	max) echo "ccs max --permission-mode bypassPermissions -p \"<sub-task prompt>\"" ;;
	ccs) echo "ccs ${CCS_PROFILE} --permission-mode bypassPermissions -p \"<sub-task prompt>\"" ;;
	pi | pi:*) echo "pi -p --no-session $(ralph_pi_model_flags "$1") ${RALPH_PI_ARGS:-} \"<sub-task prompt>\"" ;;
	esac
}
