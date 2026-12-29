/**
 * Integration tests for strict antipattern ESLint rules and upgrades.
 */

import { describe, it, expect } from "vitest";
import { type Linter, Linter as LinterClass } from "eslint";
import tseslint from "typescript-eslint";
import {
  noInlineObjectTypesRule,
  noUntypedOptionsBagRule,
  noDoubleTypeAssertionRule,
  noPromiseUnknownRule,
} from "../../src/custom-rules/strict-type-safety.js";
import {
  noMixedAsyncPatternsRule,
  requireEslintDisableReasonRule,
} from "../../src/custom-rules/strict-code-quality.js";
import { noNullUndefinedChecksRule } from "../../src/custom-rules/null-undefined-checks.js";
import { noErrorMessageParsingRule } from "../../src/custom-rules/error-handling.js";
import { nextjsBuildIgnores } from "../../src/next/ignores.js";
import { createTypeAwareBaseConfig } from "../../src/base-configs.js";

const typescriptParser = tseslint.parser as unknown as Linter.Parser;

function asPlugin(
  rules: Record<string, unknown>,
): NonNullable<Linter.Config["plugins"]>[string] {
  return { rules } as unknown as NonNullable<Linter.Config["plugins"]>[string];
}

function lintErrors(code: string, config: Linter.Config): Linter.LintMessage[] {
  return new LinterClass().verify(code, config).filter((m) => m.severity === 2);
}

const tsLanguageOptions: Linter.Config["languageOptions"] = {
  parser: typescriptParser,
  ecmaVersion: 2022,
  sourceType: "module",
};

describe("noInlineObjectTypesRule", () => {
  const config: Linter.Config = {
    plugins: {
      "@reasonabletech": asPlugin({
        "no-inline-object-types": noInlineObjectTypesRule,
      }),
    },
    rules: { "@reasonabletech/no-inline-object-types": "error" },
    languageOptions: tsLanguageOptions,
  };

  it("flags inline object literals in callable params and returns", () => {
    expect(
      lintErrors(
        `interface Client { apiCall(m: string): Promise<{ readonly ok?: boolean; readonly error?: string }>; }`,
        config,
      ),
    ).toHaveLength(1);
    expect(
      lintErrors(
        `function normalize(payload: { id: string }): string { return payload.id; }`,
        config,
      ),
    ).toHaveLength(1);
    expect(
      lintErrors(
        `type Fn = (input: { x: number }) => Promise<{ y: string }>;`,
        config,
      ),
    ).toHaveLength(2);
  });

  it("allows named interfaces and type alias RHS objects", () => {
    expect(
      lintErrors(
        `interface ApiResponse { readonly ok: boolean; }
         interface Client { apiCall(m: string): Promise<ApiResponse>; }
         type Outcome = { status: "ok" } | { status: "err" };`,
        config,
      ),
    ).toHaveLength(0);
  });
});

describe("noUntypedOptionsBagRule", () => {
  const config: Linter.Config = {
    plugins: {
      "@reasonabletech": asPlugin({
        "no-untyped-options-bag": noUntypedOptionsBagRule,
      }),
    },
    rules: { "@reasonabletech/no-untyped-options-bag": "error" },
    languageOptions: tsLanguageOptions,
  };

  it("flags Record<string, unknown> on options/args params and returns", () => {
    expect(
      lintErrors(
        `function call(method: string, options?: Record<string, unknown>): void { void method; void options; }`,
        config,
      ),
    ).toHaveLength(1);
    expect(
      lintErrors(
        `async function load(): Promise<Record<string, unknown>> { return {}; }`,
        config,
      ),
    ).toHaveLength(1);
  });

  it("allows legitimate JSON metadata bags and named interfaces", () => {
    expect(
      lintErrors(
        `function log(metadata: Record<string, unknown>): void { void metadata; }
         interface RenameArgs { readonly title: string; }
         function rename(args: RenameArgs): void { void args; }`,
        config,
      ),
    ).toHaveLength(0);
  });
});

describe("noDoubleTypeAssertionRule", () => {
  const config: Linter.Config = {
    plugins: {
      "@reasonabletech": asPlugin({
        "no-double-type-assertion": noDoubleTypeAssertionRule,
      }),
    },
    rules: { "@reasonabletech/no-double-type-assertion": "error" },
    languageOptions: tsLanguageOptions,
  };

  it("flags as unknown as T and <T><unknown>expr", () => {
    expect(
      lintErrors(`const x = raw as unknown as Target;`, config),
    ).toHaveLength(1);
    expect(lintErrors(`const x = <Target><unknown>raw;`, config)).toHaveLength(
      1,
    );
  });

  it("allows single assertions", () => {
    expect(lintErrors(`const x = raw as Target;`, config)).toHaveLength(0);
    expect(lintErrors(`const x = raw as unknown;`, config)).toHaveLength(0);
  });
});

describe("noPromiseUnknownRule", () => {
  const config: Linter.Config = {
    plugins: {
      "@reasonabletech": asPlugin({
        "no-promise-unknown": noPromiseUnknownRule,
      }),
    },
    rules: { "@reasonabletech/no-promise-unknown": "error" },
    languageOptions: tsLanguageOptions,
  };

  it("flags Promise<unknown> return types", () => {
    expect(
      lintErrors(`interface C { set(x: string): Promise<unknown>; }`, config),
    ).toHaveLength(1);
  });

  it("allows Promise<void> and named responses", () => {
    expect(
      lintErrors(`interface C { set(x: string): Promise<void>; }`, config),
    ).toHaveLength(0);
  });
});

describe("noNullUndefinedChecksRule (extended)", () => {
  const config: Linter.Config = {
    plugins: {
      "@reasonabletech": asPlugin({
        "no-null-undefined-checks": noNullUndefinedChecksRule,
      }),
    },
    rules: { "@reasonabletech/no-null-undefined-checks": "error" },
    languageOptions: tsLanguageOptions,
  };

  it("flags ||, &&, chained expressions, and member chains", () => {
    expect(
      lintErrors(`const bad = a.b === null || a.b === undefined;`, config),
    ).toHaveLength(1);
    expect(
      lintErrors(`const bad = x !== null && x !== undefined;`, config),
    ).toHaveLength(1);
    expect(
      lintErrors(
        `const bad = flag || a.b === null || a.b === undefined;`,
        config,
      ),
    ).toHaveLength(1);
  });

  it("allows single nullish checks and == null / != null", () => {
    expect(
      lintErrors(
        `const a = x === undefined;
         const b = x == null;
         const c = x != null;
         const d = foo === null || bar === undefined;`,
        config,
      ),
    ).toHaveLength(0);
  });
});

describe("noMixedAsyncPatternsRule", () => {
  const config: Linter.Config = {
    plugins: {
      "@reasonabletech": asPlugin({
        "no-mixed-async-patterns": noMixedAsyncPatternsRule,
      }),
    },
    rules: { "@reasonabletech/no-mixed-async-patterns": "error" },
    languageOptions: tsLanguageOptions,
  };

  it("flags .then/.catch/.finally inside async functions", () => {
    expect(
      lintErrors(
        `async function run(): Promise<number> { return load().then((v) => v); }`,
        config,
      ),
    ).toHaveLength(1);
    expect(
      lintErrors(
        `const run = async (): Promise<void> => { await a(); b().catch(() => {}); };`,
        config,
      ),
    ).toHaveLength(1);
  });

  it("allows .then in non-async functions and pure await in async functions", () => {
    expect(
      lintErrors(
        `function run(): Promise<number> { return load().then((v) => v); }
         async function ok(): Promise<number> { const v = await load(); return v; }`,
        config,
      ),
    ).toHaveLength(0);
  });
});

describe("requireEslintDisableReasonRule", () => {
  const config: Linter.Config = {
    linterOptions: { noInlineConfig: true },
    plugins: {
      "@reasonabletech": asPlugin({
        "require-eslint-disable-reason": requireEslintDisableReasonRule,
      }),
    },
    rules: { "@reasonabletech/require-eslint-disable-reason": "error" },
    languageOptions: tsLanguageOptions,
  };

  it("flags blanket disables and missing or short reasons", () => {
    expect(
      lintErrors(`/* eslint-disable */\nconst x = 1;`, config),
    ).toHaveLength(1);
    expect(
      lintErrors(
        `// eslint-disable-next-line no-console\nconsole.log(1);`,
        config,
      ),
    ).toHaveLength(1);
    expect(
      lintErrors(
        `// eslint-disable-next-line no-console -- short\nconsole.log(1);`,
        config,
      ),
    ).toHaveLength(1);
  });

  it("allows targeted disables with -- reason or preceding // Reason:", () => {
    expect(
      lintErrors(
        `// eslint-disable-next-line no-console -- CLI stdout output required by contract\nconsole.log(1);`,
        config,
      ),
    ).toHaveLength(0);
    expect(
      lintErrors(
        `// Reason: SDK exposes untyped response payload\n// eslint-disable-next-line no-console\nconsole.log(1);`,
        config,
      ),
    ).toHaveLength(0);
  });
});

describe("noErrorMessageParsingRule (hardened)", () => {
  const config: Linter.Config = {
    plugins: {
      "@reasonabletech": asPlugin({
        "no-error-message-parsing": noErrorMessageParsingRule,
      }),
    },
    rules: { "@reasonabletech/no-error-message-parsing": "error" },
    languageOptions: tsLanguageOptions,
  };

  it("flags chained transforms, !==, RHS comparisons, and indexOf/search", () => {
    expect(
      lintErrors(
        `const a = err.message.toLowerCase().includes("timeout");`,
        config,
      ),
    ).toHaveLength(1);
    expect(lintErrors(`const b = err.message !== "ok";`, config)).toHaveLength(
      1,
    );
    expect(
      lintErrors(`const c = "Network Error" === err.message;`, config),
    ).toHaveLength(1);
    expect(
      lintErrors(`const d = /timeout/i.test(err.message.trim());`, config),
    ).toHaveLength(1);
    expect(
      lintErrors(`const e = err.message.indexOf("401");`, config),
    ).toHaveLength(1);
  });

  it("allows structured error checks and message length/undefined checks", () => {
    expect(
      lintErrors(
        `const a = err.code === "ECONNREFUSED";
         const b = err.message.length > 0;
         const c = err.message !== undefined;`,
        config,
      ),
    ).toHaveLength(0);
  });
});

describe("base config test exemptions and Next.js Cloudflare ignores", () => {
  it("relaxes strict structural rules in test files while keeping correctness rules", () => {
    const configs = createTypeAwareBaseConfig(import.meta.dirname);
    const testBlock = configs.find(
      (c) =>
        Array.isArray(c.files) &&
        c.files.some((pattern) => String(pattern).includes(".test.ts")),
    );
    expect(testBlock?.rules).toMatchObject({
      "@reasonabletech/no-inline-object-types": "off",
      "@reasonabletech/no-untyped-options-bag": "off",
      "@reasonabletech/no-double-type-assertion": "off",
      "@reasonabletech/no-promise-unknown": "off",
      "@reasonabletech/require-eslint-disable-reason": "off",
    });
  });

  it("includes Cloudflare build output directories in nextjsBuildIgnores", () => {
    expect(nextjsBuildIgnores).toContain(".open-next/**");
    expect(nextjsBuildIgnores).toContain(".cloudflare/**");
    expect(nextjsBuildIgnores).toContain(".wrangler/**");
  });
});
