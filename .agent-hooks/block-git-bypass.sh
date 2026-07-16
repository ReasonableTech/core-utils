#!/bin/bash
# Deny Git quality bypasses for AI tool invocations without changing Git itself.
# Humans retain the normal --no-verify behavior in their shells.

set -euo pipefail

INPUT="$(cat)"
if command -v jq >/dev/null 2>&1; then
    COMMAND="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')"
else
    COMMAND="$(printf '%s' "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
fi

is_commit=0
is_push=0
printf '%s' "$COMMAND" | grep -Eq 'git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit([[:space:]]|$)' && is_commit=1
printf '%s' "$COMMAND" | grep -Eq 'git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+push([[:space:]]|$)' && is_push=1

reason=""
if { [ "$is_commit" -eq 1 ] || [ "$is_push" -eq 1 ]; } &&
   printf '%s' "$COMMAND" | grep -Eq '(^|[[:space:]])--no-verify([=[:space:]]|$)'; then
    reason="Agents may not use --no-verify. Fix or explicitly diagnose the failing gate."
elif [ "$is_commit" -eq 1 ] &&
     printf '%s' "$COMMAND" | grep -Eq '(^|[[:space:]])--allow-empty([=[:space:]]|$)'; then
    reason="Agents may not create empty commits. Group work around a real tree change."
elif [ "$is_commit" -eq 1 ] &&
     printf '%s' "$COMMAND" | grep -Eq '(^|[[:space:]])(-m|--message)([=[:space:]]|$)'; then
    reason="Agents must review a complete message file and commit with -F."
fi

[ -n "$reason" ] || exit 0
printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"%s"}}\n' "$reason"
