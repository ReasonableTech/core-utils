---
"@reasonabletech/eslint-config": minor
---

Add strict antipattern ESLint rules (`no-inline-object-types`, `no-untyped-options-bag`, `no-double-type-assertion`, `no-promise-unknown`, `no-mixed-async-patterns`, `require-eslint-disable-reason`), wire `no-null-undefined-checks` into the preset, extend `no-null-undefined-checks` (`&&`, member chains, associative chains) and `no-error-message-parsing` (transform chains, `!==`, RHS comparisons, `indexOf`/`search`), and include Cloudflare build directories (`.open-next/**`, `.cloudflare/**`, `.wrangler/**`) in `nextjsBuildIgnores`.
