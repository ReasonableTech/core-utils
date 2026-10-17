#!/bin/bash
# Exercise the portable commit policy in disposable Git repositories.

set -euo pipefail

SOURCE_ROOT="$(git rev-parse --show-toplevel)"
SOURCE_VALIDATOR="${1:-$SOURCE_ROOT/.githooks/validate-commit-policy}"
# Name the repository from its remote, not its directory. Inside a worktree the
# directory is named after the branch, which would leave the scope catalog below
# with no case to match.
SOURCE_REPOSITORY="$(git -C "$SOURCE_ROOT" config --get remote.origin.url 2>/dev/null || true)"
SOURCE_REPOSITORY="$(basename "${SOURCE_REPOSITORY:-$SOURCE_ROOT}")"
SOURCE_REPOSITORY="${SOURCE_REPOSITORY%.git}"
SOURCE_REPOSITORY="${SOURCE_REPOSITORY%-commit-policy-v2}"
PASSED=0
FAILED=0
TMP_ROOT="$(mktemp -d -t commit-policy-tests.XXXXXX)"
trap 'rm -rf "$TMP_ROOT"' EXIT

record_pass() {
    PASSED=$((PASSED + 1))
    printf 'ok %d - %s\n' "$PASSED" "$1"
}

record_fail() {
    FAILED=$((FAILED + 1))
    printf 'not ok %d - %s\n%s\n' "$((PASSED + FAILED))" "$1" "$2" >&2
}

new_repo() {
    local name="$1" repo="$TMP_ROOT/$1" blob tree commit
    mkdir -p "$repo/.githooks"
    git -C "$repo" init -q
    git -C "$repo" config user.name 'Policy Fixture'
    git -C "$repo" config user.email 'fixture@example.com'
    blob="$(printf '%s\n' 'commit policy fixture' \
        | git -C "$repo" hash-object -w --stdin)"
    tree="$(printf '100644 blob %s\t.fixture\n' "$blob" \
        | git -C "$repo" mktree)"
    commit="$(printf '%s\n\n%s\n' 'chore: Establish fixture repository' \
        'Provide a stable index for commit policy tests.' \
        | git -C "$repo" commit-tree "$tree")"
    git -C "$repo" update-ref HEAD "$commit"
    cp "$SOURCE_VALIDATOR" "$repo/.githooks/validate-commit-policy"
    cp "$SOURCE_ROOT/.githooks/commit-msg" "$repo/.githooks/commit-msg"
    cp "$SOURCE_ROOT/.githooks/prepare-commit-msg" "$repo/.githooks/prepare-commit-msg"
    chmod +x "$repo/.githooks/validate-commit-policy" "$repo/.githooks/commit-msg" \
        "$repo/.githooks/prepare-commit-msg"
    printf '%s\n' alpha beta > "$repo/allowed-scopes.txt"
    printf '%s\n' \
        'neutral:CHANGELOG.md,*.lock' \
        'alpha:src/alpha/**,tests/alpha/**,docs/alpha/**' \
        'beta:src/beta/**,tests/beta/**,docs/beta/**' > "$repo/commit-scopes.conf"
    printf '%s\n' "$repo"
}

write_message() {
    local destination="$1" subject="$2" body="$3" attribution="${4:-Co-authored-by: Policy Fixture <fixture@example.com>}"
    {
        printf '%s\n\n' "$subject"
        [ -n "$body" ] && printf '%s\n' "$body"
        if [ "$attribution" != '__NONE__' ]; then
            printf '\n%s\n' "$attribution"
        fi
    } > "$destination"
}

stage_path() {
    local repo="$1" filepath="$2" content="$3"
    mkdir -p "$(dirname "$repo/$filepath")"
    printf '%s\n' "$content" > "$repo/$filepath"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add "$filepath"
}

commit_path() {
    local repo="$1" filepath="$2" content="$3" subject="$4" body="$5"
    local message="$repo/message.txt"
    stage_path "$repo" "$filepath" "$content"
    write_message "$message" "$subject" "$body"
    git -C "$repo" -c core.hooksPath=/dev/null commit -q -F "$message"
    rm -f "$message"
}

run_validator() {
    local repo="$1"
    shift
    (cd "$repo" && .githooks/validate-commit-policy "$@")
}

run_validator_with_jobs() {
    local repo="$1" jobs="$2"
    shift 2
    (cd "$repo" && COMMIT_POLICY_JOBS="$jobs" .githooks/validate-commit-policy "$@")
}

expect_status() {
    local name="$1" expected="$2"
    shift 2
    local output status
    set +e
    output="$("$@" 2>&1)"
    status=$?
    set -e
    if [ "$status" -eq "$expected" ]; then
        record_pass "$name"
    else
        record_fail "$name" "expected status $expected, got $status: $output"
    fi
}

expect_failure_containing() {
    local name="$1" expected_text="$2"
    shift 2
    local output status
    set +e
    output="$("$@" 2>&1)"
    status=$?
    set -e
    if [ "$status" -ne 0 ] && printf '%s' "$output" | grep -Fq "$expected_text"; then
        record_pass "$name"
    else
        record_fail "$name" "expected failure containing '$expected_text': $output"
    fi
}

test_message_contract() {
    local repo message
    repo="$(new_repo message-contract)"
    stage_path "$repo" src/alpha/value.ts 'export const value = 1;'

    message="$repo/missing-body.txt"
    write_message "$message" 'fix(alpha): Correct exported value' ''
    expect_failure_containing 'missing body fails' 'explanatory body' \
        run_validator "$repo" --message-file "$message"

    message="$repo/trailer-only.txt"
    write_message "$message" 'fix(alpha): Correct exported value' ''
    expect_failure_containing 'trailer-only body fails' 'explanatory body' \
        run_validator "$repo" --message-file "$message"

    message="$repo/missing-attribution.txt"
    write_message "$message" 'fix(alpha): Correct exported value' \
        'Keep the public value aligned with its documented contract.' '__NONE__'
    expect_failure_containing 'missing attribution fails' 'attribution is missing' \
        run_validator "$repo" --message-file "$message"

    message="$repo/valid.txt"
    write_message "$message" 'fix(alpha): Correct exported value' \
        'Keep the public value aligned with its documented contract.'
    expect_status 'valid message passes' 0 \
        run_validator "$repo" --message-file "$message"
}

test_scope_contract() {
    local repo message
    repo="$(new_repo scope-contract)"
    stage_path "$repo" src/alpha/value.ts 'export const value = 1;'

    message="$repo/unscoped.txt"
    write_message "$message" 'fix: Correct exported value' \
        'Keep the Alpha contract aligned with its documented behavior.'
    expect_failure_containing 'clear scope omission fails' "omits the clear 'alpha' scope" \
        run_validator "$repo" --message-file "$message"

    message="$repo/dishonest.txt"
    write_message "$message" 'fix(beta): Correct exported value' \
        'Keep the Alpha contract aligned with its documented behavior.'
    expect_failure_containing 'dishonest scope fails' "does not own the changed paths" \
        run_validator "$repo" --message-file "$message"

    stage_path "$repo" src/beta/value.ts 'export const beta = 1;'
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add src/alpha/value.ts src/beta/value.ts
    message="$repo/cross-domain.txt"
    write_message "$message" 'fix: Align shared exported values' \
        'Keep the cross-domain Alpha and Beta contracts consistent.'
    expect_status 'honest cross-domain message passes' 0 \
        run_validator "$repo" --message-file "$message"
}

test_prepare_does_not_invent_attribution() {
    local repo message original
    repo="$(new_repo prepare-attribution)"
    message="$repo/message.txt"
    original="$repo/original.txt"
    printf '%s\n\n%s\n' 'fix(alpha): Correct exported value' \
        'Keep the public value aligned with its documented contract.' > "$message"
    cp "$message" "$original"
    "$repo/.githooks/prepare-commit-msg" "$message"
    if cmp -s "$original" "$message"; then
        record_pass 'prepare hook leaves attribution to the committer'
    else
        record_fail 'prepare hook leaves attribution to the committer' "$(cat "$message")"
    fi
}

test_amend_contract() {
    local repo message
    repo="$(new_repo amend-contract)"
    git -C "$repo" config core.hooksPath .githooks
    git -C "$repo" read-tree HEAD
    message="$repo/amended.txt"
    write_message "$message" 'chore: Clarify fixture repository purpose' \
        'Keep the existing outcome amendable while validating its final message.'
    expect_status 'message-only amend passes policy' 0 \
        git -C "$repo" commit --amend -q -F "$message"
}

test_local_merge_guard() {
    local repo message git_dir
    repo="$(new_repo local-merge)"
    stage_path "$repo" src/alpha/value.ts 'export const value = 1;'
    message="$repo/message.txt"
    write_message "$message" 'fix(alpha): Correct exported value' \
        'Keep the public value aligned with its documented contract.'
    git_dir="$(git -C "$repo" rev-parse --git-dir)"
    printf '%040d\n' 1 > "$repo/$git_dir/MERGE_HEAD"
    expect_failure_containing 'local merge state fails' 'Merge commits are not allowed' \
        run_validator "$repo" --message-file "$message"
}

test_committed_merge_guard() {
    local repo first second merge tree message output status
    repo="$(new_repo committed-merge)"
    commit_path "$repo" src/alpha/one.ts 'one' \
        'fix(alpha): Correct first value' 'Keep the first value internally consistent.'
    first="$(git -C "$repo" rev-parse HEAD)"
    git -C "$repo" switch -q -c side
    commit_path "$repo" src/alpha/two.ts 'two' \
        'fix(alpha): Correct second value' 'Keep the second value internally consistent.'
    second="$(git -C "$repo" rev-parse HEAD)"
    tree="$(git -C "$repo" rev-parse 'HEAD^{tree}')"
    message="$repo/merge-message.txt"
    write_message "$message" 'fix(alpha): Reconcile values' \
        'Keep both independently corrected values available together.'
    merge="$(git -C "$repo" commit-tree "$tree" -p "$first" -p "$second" < "$message")"
    git -C "$repo" update-ref refs/heads/merged "$merge"
    expect_failure_containing 'committed merge fails' 'Merge commits are not allowed' \
        run_validator "$repo" --commit "$merge"
}

test_fragmented_overlap() {
    local repo base
    repo="$(new_repo fragmented-overlap)"
    printf '%s\n' base > "$repo/README.md"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add README.md
    write_message "$repo/base.txt" 'chore: Establish fixture baseline' \
        'Provide a stable parent for the fragmentation fixture.'
    git -C "$repo" -c core.hooksPath=/dev/null commit -q -F "$repo/base.txt"
    base="$(git -C "$repo" rev-parse HEAD)"
    commit_path "$repo" src/alpha/value.ts 'one' \
        'feat(alpha): Add value normalization' \
        'Expose normalized values to Alpha consumers.'
    commit_path "$repo" src/alpha/value.ts 'two' \
        'test(alpha): Cover value normalization' \
        'Keep the normalization contract protected from regressions.'
    expect_failure_containing 'overlapping micro-commits fail as fragmented' \
        'Fragmented outcome' run_validator "$repo" --range "$base..HEAD"
}

test_fragmented_code_and_test() {
    local repo base
    repo="$(new_repo fragmented-code-test)"
    printf '%s\n' base > "$repo/README.md"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add README.md
    write_message "$repo/base.txt" 'chore: Establish fixture baseline' \
        'Provide a stable parent for the fragmentation fixture.'
    git -C "$repo" -c core.hooksPath=/dev/null commit -q -F "$repo/base.txt"
    base="$(git -C "$repo" rev-parse HEAD)"
    commit_path "$repo" src/alpha/widget.ts 'widget' \
        'feat(alpha): Add widget parsing' \
        'Let Alpha consumers parse widget payloads.'
    commit_path "$repo" tests/alpha/widget.test.ts 'widget test' \
        'test(alpha): Cover widget parsing' \
        'Protect widget parsing behavior from regressions.'
    expect_failure_containing 'code and test micro-commits fail as fragmented' \
        'Fragmented outcome' run_validator "$repo" --range "$base..HEAD"
}

test_independent_small_commits() {
    local repo base
    repo="$(new_repo independent-small)"
    printf '%s\n' base > "$repo/README.md"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add README.md
    write_message "$repo/base.txt" 'chore: Establish fixture baseline' \
        'Provide a stable parent for independent small fixes.'
    git -C "$repo" -c core.hooksPath=/dev/null commit -q -F "$repo/base.txt"
    base="$(git -C "$repo" rev-parse HEAD)"
    commit_path "$repo" src/alpha/parser.ts 'parser' \
        'fix(alpha): Bound parser retries' \
        'Prevent malformed payloads from retrying indefinitely.'
    commit_path "$repo" src/alpha/cache.ts 'cache' \
        'fix(alpha): Honor cache expiry' \
        'Prevent stale Alpha values from surviving their configured TTL.'
    expect_status 'independent small commits pass' 0 \
        run_validator "$repo" --range "$base..HEAD"
}

test_install_enables_linear_updates() {
    local repo="$TMP_ROOT/install-hooks"
    mkdir -p "$repo/scripts" "$repo/.githooks"
    git -C "$repo" init -q
    printf 'fixture=true\n' > "$repo/.githooks/hooks.conf"
    printf '2.0.1\n' > "$repo/.githooks/commit-policy.version"
    printf 'fixture checksum\n' > "$repo/.githooks/commit-policy.sha256"
    cp "$SOURCE_ROOT/scripts/install-hooks.sh" "$repo/scripts/install-hooks.sh"
    chmod +x "$repo/scripts/install-hooks.sh"
    (cd "$repo" && scripts/install-hooks.sh >/dev/null)
    if [ "$(git -C "$repo" config --get pull.rebase || true)" = true ] &&
       [ "$(git -C "$repo" config --get merge.ff || true)" = only ]; then
        record_pass 'hook installation enables linear updates'
    else
        record_fail 'hook installation enables linear updates' \
            'expected pull.rebase=true and merge.ff=only'
    fi
    if [ ! -x "$repo/.githooks/hooks.conf" ] &&
       [ ! -x "$repo/.githooks/commit-policy.version" ] &&
       [ ! -x "$repo/.githooks/commit-policy.sha256" ]; then
        record_pass 'hook installation leaves configuration non-executable'
    else
        record_fail 'hook installation leaves configuration non-executable' \
            'a commit-policy configuration file was made executable'
    fi
}

test_product_scope_ownership() {
    local repo message
    repo="$(new_repo product-scopes)"
    cp "$SOURCE_ROOT/allowed-scopes.txt" "$repo/allowed-scopes.txt"
    cp "$SOURCE_ROOT/commit-scopes.conf" "$repo/commit-scopes.conf"
    commit_path "$repo" README.md 'scope fixture' \
        'chore: Establish scope fixture baseline' \
        'Provide a stable index for cross-product ownership fixtures.'

    mkdir -p "$repo/apps/tabula-cloud/src" \
        "$repo/apps/tabula-web/src" \
        "$repo/packages/products/tabula/src" \
        "$repo/packages/ui/tabula-mcp-app/src"
    printf 'cloud\n' > "$repo/apps/tabula-cloud/src/app.ts"
    printf 'web\n' > "$repo/apps/tabula-web/src/app.ts"
    printf 'core\n' > "$repo/packages/products/tabula/src/index.ts"
    printf 'mcp\n' > "$repo/packages/ui/tabula-mcp-app/src/index.ts"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add apps/tabula-cloud/src/app.ts apps/tabula-web/src/app.ts \
        packages/products/tabula/src/index.ts packages/ui/tabula-mcp-app/src/index.ts
    message="$repo/tabula.txt"
    write_message "$message" 'feat(tabula): Unify managed database workflows' \
        'Keep every Tabula surface on one managed database contract.'
    expect_status 'Tabula scope spans product surfaces' 0 \
        run_validator "$repo" --message-file "$message"

    rm -rf "$repo/apps" "$repo/packages"
    mkdir -p "$repo/platform-rs/crates/platform-runtime/src" \
        "$repo/packages/platform/runtime-observability/src"
    printf 'rust\n' > "$repo/platform-rs/crates/platform-runtime/src/lib.rs"
    printf 'ts\n' > "$repo/packages/platform/runtime-observability/src/index.ts"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add platform-rs/crates/platform-runtime/src/lib.rs \
        packages/platform/runtime-observability/src/index.ts
    message="$repo/platform.txt"
    write_message "$message" 'feat(platform): Align execution runtimes' \
        'Keep the Rust and TypeScript platform runtimes compatible.'
    expect_status 'Platform scope spans Rust and TypeScript surfaces' 0 \
        run_validator "$repo" --message-file "$message"

    rm -rf "$repo/platform-rs" "$repo/packages"
    mkdir -p "$repo/apps/lovelace-lattice-gateway/src" \
        "$repo/crates/lattice-core/src" "$repo/packages/lattice/src"
    printf 'gateway\n' > "$repo/apps/lovelace-lattice-gateway/src/app.ts"
    printf 'core\n' > "$repo/crates/lattice-core/src/lib.rs"
    printf 'client\n' > "$repo/packages/lattice/src/index.ts"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add apps/lovelace-lattice-gateway/src/app.ts \
        crates/lattice-core/src/lib.rs packages/lattice/src/index.ts
    message="$repo/lattice.txt"
    write_message "$message" 'feat(lattice): Align distributed host contracts' \
        'Keep gateway, daemon, and client behavior on one product contract.'
    expect_status 'Lattice scope spans gateway, daemon, and client' 0 \
        run_validator "$repo" --message-file "$message"

    rm -rf "$repo/apps" "$repo/crates" "$repo/packages"
    mkdir -p "$repo/apps/lovelace-accounts-service/src" \
        "$repo/apps/forge-web/src/app/api/auth"
    printf 'accounts\n' > "$repo/apps/lovelace-accounts-service/src/app.ts"
    printf 'forge\n' > "$repo/apps/forge-web/src/app/api/auth/route.ts"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add apps/lovelace-accounts-service/src/app.ts \
        apps/forge-web/src/app/api/auth/route.ts
    message="$repo/auth.txt"
    write_message "$message" 'fix(auth): Align federated verification' \
        'Keep account and Forge verification on one identity contract.'
    expect_status 'Auth scope spans account and federated surfaces' 0 \
        run_validator "$repo" --message-file "$message"

    mkdir -p "$repo/apps/tabula-cloud/src"
    printf 'tabula\n' > "$repo/apps/tabula-cloud/src/app.ts"
    git -C "$repo" restore --staged . >/dev/null 2>&1 && \
        git -C "$repo" add apps/lovelace-accounts-service/src/app.ts \
        apps/tabula-cloud/src/app.ts
    message="$repo/dishonest-product.txt"
    write_message "$message" 'fix(auth): Align unrelated products' \
        'This fixture proves Auth cannot claim a Tabula implementation.'
    expect_failure_containing 'product scope rejects unrelated product paths' \
        'does not own the changed paths' run_validator "$repo" \
        --message-file "$message"
}

test_repository_scope_catalog() {
    local repo path scope message
    repo="$(new_repo repository-scope)"
    cp "$SOURCE_ROOT/allowed-scopes.txt" "$repo/allowed-scopes.txt"
    cp "$SOURCE_ROOT/commit-scopes.conf" "$repo/commit-scopes.conf"
    case "$SOURCE_REPOSITORY" in
        anvil-experiments) scope=runtime; path=crates/anvil-runtime/src/lib.rs ;;
        claude-plugins) scope=audit-standards; path=plugins/audit-standards/SKILL.md ;;
        core-utils) scope=utils; path=packages/utils/src/index.ts ;;
        lovelace-android) scope=auth; path=features/auth/src/main/Auth.kt ;;
        lovelace-apple) scope=auth; path=Lovelace/Features/Auth/Auth.swift ;;
        lovelace-windows) scope=auth; path=docs/architecture/auth/README.md ;;
        website) scope=site; path=app/page.tsx ;;
        ssps) scope=''; path=SPEC.md ;;
        *) record_fail 'repository scope fixture is configured' \
               "unknown repository $SOURCE_REPOSITORY"; return ;;
    esac
    stage_path "$repo" "$path" 'scope fixture'
    message="$repo/message.txt"
    if [ -n "$scope" ]; then
        write_message "$message" "fix($scope): Verify repository ownership" \
            'Keep the repository scope catalog executable and current.'
    else
        write_message "$message" 'fix: Verify repository ownership' \
            'Keep the unscoped specification catalog executable and current.'
    fi
    expect_status 'repository scope catalog accepts its owned path' 0 \
        run_validator "$repo" --message-file "$message"
}

test_full_batch_range() {
    local repo base
    repo="$(new_repo full-batch)"
    base="$(git -C "$repo" rev-parse HEAD)"
    commit_path "$repo" src/alpha/parser.ts 'parser' \
        'fix(alpha): Bound parser retries' \
        'Prevent malformed payloads from retrying indefinitely.'
    commit_path "$repo" src/beta/cache.ts 'cache' \
        'fix(beta): Honor cache expiry' \
        'Prevent stale Beta values from surviving their configured TTL.'
    # Two commits with a job limit of two fill the last batch exactly, which
    # leaves no process to wait on after the loop.
    expect_status 'a range that fills its last batch exactly passes' 0 \
        run_validator_with_jobs "$repo" 2 --range "$base..HEAD"
}

test_message_contract
test_scope_contract
test_prepare_does_not_invent_attribution
test_amend_contract
test_local_merge_guard
test_committed_merge_guard
test_fragmented_overlap
test_fragmented_code_and_test
test_independent_small_commits
test_full_batch_range
test_install_enables_linear_updates
if [ "$SOURCE_REPOSITORY" = lovelace ]; then
    test_product_scope_ownership
else
    test_repository_scope_catalog
fi

printf '1..%d\n' "$((PASSED + FAILED))"
printf '%d passed, %d failed\n' "$PASSED" "$FAILED"
[ "$FAILED" -eq 0 ]
