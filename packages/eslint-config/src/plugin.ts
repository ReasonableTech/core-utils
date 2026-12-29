/**
 * ReasonableTech ESLint plugin
 *
 * Aggregates all custom ESLint rules into a single plugin object for
 * registration in flat config via `plugins: { "@reasonabletech": reasonableTechPlugin }`.
 */

import {
  noDependencyBundlingRule,
  noConstructorInstantiationRule,
} from "./custom-rules/architecture-patterns.js";
import {
  noLinterDisablingRule,
  noBarrelExportsRule,
  noMixedAsyncPatternsRule,
  requireEslintDisableReasonRule,
} from "./custom-rules/code-quality.js";
import {
  noErrorMessageParsingRule,
  noInlineErrorUnionsRule,
} from "./custom-rules/error-handling.js";
import { noNullUndefinedChecksRule } from "./custom-rules/null-undefined-checks.js";
import { useResultHelpersRule } from "./custom-rules/platform-conventions.js";
import {
  noAsAnyRule,
  noInlineObjectTypesRule,
  noUntypedOptionsBagRule,
  noDoubleTypeAssertionRule,
  noPromiseUnknownRule,
} from "./custom-rules/type-safety.js";

export const reasonableTechPlugin = {
  meta: {
    name: "@reasonabletech/eslint-plugin",
    version: "0.2.0",
  },
  rules: {
    "no-as-any": noAsAnyRule,
    "no-barrel-exports": noBarrelExportsRule,
    "no-constructor-instantiation": noConstructorInstantiationRule,
    "no-dependency-bundling": noDependencyBundlingRule,
    "no-double-type-assertion": noDoubleTypeAssertionRule,
    "no-error-message-parsing": noErrorMessageParsingRule,
    "no-inline-error-unions": noInlineErrorUnionsRule,
    "no-inline-object-types": noInlineObjectTypesRule,
    "no-linter-disabling": noLinterDisablingRule,
    "no-mixed-async-patterns": noMixedAsyncPatternsRule,
    "no-null-undefined-checks": noNullUndefinedChecksRule,
    "no-promise-unknown": noPromiseUnknownRule,
    "no-untyped-options-bag": noUntypedOptionsBagRule,
    "require-eslint-disable-reason": requireEslintDisableReasonRule,
    "use-result-helpers": useResultHelpersRule,
  },
};
