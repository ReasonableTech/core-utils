#!/bin/bash
#
# install-hooks.sh — activate this repository's version-controlled git hooks.
#
# Points git at the in-tree .githooks/ directory (core.hooksPath=.githooks) so
# the committed hooks run with no per-clone copy step and no drift. This is the
# ReasonableTech standard activation mechanism, identical across every repo.
#
# Idempotent and safe to re-run. core.hooksPath is stored in the repository's
# shared config, so this covers all linked worktrees at once — you do not need
# to re-run it per worktree.
#
# Usage:  ./scripts/install-hooks.sh

set -euo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"

# Clear any prior value first (e.g. an absolute path written by an older
# copy-based installer) so the relative path below takes effect cleanly.
git config --unset-all core.hooksPath 2>/dev/null || true
git config core.hooksPath .githooks
git config pull.rebase true
git config merge.ff only

for hook in .githooks/*; do
    case "$hook" in
        *.conf|*.sha256|*.version) continue ;;
    esac
    [ -f "$hook" ] && chmod +x "$hook"
done

RESOLVED="$(git config --get core.hooksPath || true)"
if [ "$RESOLVED" != ".githooks" ]; then
    echo "Failed to set core.hooksPath to .githooks (resolved: '${RESOLVED:-unset}')." >&2
    echo "A conflicting value may be set at another config scope. Inspect with:" >&2
    echo "  git config --show-origin --get-all core.hooksPath" >&2
    exit 1
fi

echo "Git hooks activated: core.hooksPath -> .githooks"
echo "Linear updates activated: pull.rebase=true and merge.ff=only"
echo "Hooks now run from the version-controlled .githooks/ directory."
echo "Note: this also enables this repo's pre-commit and pre-push checks."
