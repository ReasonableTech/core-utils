# Commit Message & Git Standards

> Reference for commit messages and git workflow in this repository.

> **Shared standard.** These conventions are the ReasonableTech standard, applied
> consistently across our repositories. The canonical reference is the
> `git-standards` plugin. Each repository pins the portable validator and keeps
> its product-specific scope ownership map locally.

## Format

```
type(scope): short imperative description

Body explaining WHY (wrapped at 72 columns).

Optional trailers (Co-authored-by, Fixes #123, BREAKING CHANGE: ...).
```

## Enforced by the `commit-msg` hook

- **Conventional format**: `type(scope): description` (optional `!` before the
  colon marks a breaking change).
- **Seven types only**: `feat fix docs refactor test chore perf`. The `style`
  type is retired — use `chore` for formatting/whitespace; build, dependency, and
  CI changes also use `chore`.
- **Scope** is strongly preferred whenever a clear product, domain, package, or
  cross-package concern owns the change. It must appear in `allowed-scopes.txt`
  and own all non-neutral changed paths in `commit-scopes.conf`. Omit it only
  when no honest shared scope exists.
- **Body required for every commit type** — explain why the change exists.
  Trailers do not count as a body, and reconciliation filler is rejected.
- **Attribution required** using the canonical `Co-authored-by` trailer. The
  committer or agent must identify the actual collaborator; hooks never invent
  or substitute an identity.
- **Title ≤ 72 characters**, with proper capitalization for technology names
  and initialisms.
- **Body lines ≤ 72 characters** (the subject and trailers are exempt).
- **No empty or merge commits.** History must remain linear and every commit
  must change the tree.
- **Amends remain supported.** Hooks validate the final amended commit and do
  not reject a message-only amend for reusing the existing tree.

The same validator runs for proposed messages, complete commits, outgoing
ranges, and CI.

## Writing good messages

- The subject says _what_ changed; the body says _why_. The diff already shows
  how.
- For product behavior, write the body as if read by a consumer of the app or
  library:
  describe behavior and impact, not internal class names or mechanics.
- Capitalize proper nouns and initialisms (API, OAuth, JWT, URL, SwiftUI, Kotlin,
  Gradle, …) — in the title and the body. Scope names stay lowercase.
- No project phase numbers, no file/line counts, no self-congratulation.

## Git workflow rules

- **Atomic staging chain.** Always reset the index, stage explicit paths, and
  commit in a single chain:

  ```bash
  git restore --staged . && git add <paths...> && git commit -F <message-file>
  ```

  Never run a bare `git add` without the leading `git restore --staged .` in the
  same chain. The index accumulates contamination (partial stages, recovered
  `index.lock` entries) between calls.

- **Use `-F`, not `-m`.** Write the message to a file and `git commit -F <file>`
  so multi-paragraph bodies wrap correctly and are easy to review.

- **Never `git add -A` / `git add .`**, never `git reset --hard` on uncommitted
  work, never `git push --force` to a shared branch.

- **Human bypasses remain available.** Repository policy does not disable
  Git's `--no-verify` option. Humans may bypass local hooks for exceptional
  work, but the resulting commits must pass range validation and CI before
  integration. Agents may not use bypass flags.

- **Protected branches.** Never rebase or rewrite `main`/`master`/`release/*` —
  the `pre-rebase` hook blocks it. Branch from `main` and open a PR.

## Hooks in this repo

Activate once per clone (idempotent, repo-wide incl. worktrees):

```bash
./scripts/install-hooks.sh
```

This sets `core.hooksPath=.githooks`. The hooks are:

- **prepare-commit-msg** — tracks message-only amend context.
- **commit-msg** — the complete contract above.
- **pre-commit** — a fast per-toolchain gate (compile / lint).
- **pre-push** — the fuller build/test and outgoing-history gate.
- **pre-rebase** — protects `main`/`master`/`release/*`.

## Outcome-sized linear history

One commit represents one independently revertible product or package outcome.
Keep its implementation, tests, documentation, configuration, migrations, and
release metadata together. Small commits are valid only when they are complete
and independently useful; the range validator rejects adjacent fragments with
the same scope and outcome evidence.

Use a product scope when that product owns every non-neutral path. Product
scopes may span apps, packages, services, crates, tests, and product
documentation. Omit the scope only for honest cross-domain work.

Merge commits are never allowed. Install hooks with
`scripts/install-hooks.sh`; it configures rebased pulls and fast-forward-only
merges. Humans retain Git's local `--no-verify` escape hatch, while CI still
validates their introduced history. Agents must never bypass hooks.
