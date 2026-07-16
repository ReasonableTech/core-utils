#!/bin/bash
# Verify that the installed policy files still match their pinned manifest.

set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
MANIFEST="$ROOT/.githooks/commit-policy.sha256"

if [ ! -f "$MANIFEST" ]; then
    echo "Commit policy drift check failed: $MANIFEST is missing." >&2
    exit 1
fi

cd "$ROOT"
if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 -c "$MANIFEST"
else
    sha256sum -c "$MANIFEST"
fi

for required in .githooks/commit-msg .githooks/prepare-commit-msg \
    .githooks/validate-commit-policy scripts/install-hooks.sh \
    scripts/test-commit-policy.sh; do
    if [ ! -x "$required" ]; then
        echo "Commit policy drift check failed: $required is not executable." >&2
        exit 1
    fi
done

echo "Commit policy installation matches its pinned manifest."
