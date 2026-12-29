/**
 * Custom ESLint rule: no-null-undefined-checks
 *
 * Flags code that checks for both null and undefined on the same expression
 * (identifiers or member chains) using either `||` (`===`, `==`) or `&&`
 * (`!==`, `!=`), including associative logical chains.
 */

import {
  ESLintUtils,
  AST_NODE_TYPES,
  type TSESLint,
  type TSESTree,
} from "@typescript-eslint/utils";

const ALL_OPERATORS = new Set(["===", "==", "!==", "!="]);
const NEQ_OPERATORS = new Set(["!==", "!="]);

/**
 * Flatten operands of an associative logical expression chain.
 * @param node LogicalExpression AST node.
 * @param operator Target logical operator (`||` or `&&`).
 * @returns Flattened operand nodes.
 */
function flattenLogicalOperands(
  node: TSESTree.Node,
  operator: "||" | "&&",
): TSESTree.Node[] {
  if (
    node.type === AST_NODE_TYPES.LogicalExpression &&
    node.operator === operator
  ) {
    return [
      ...flattenLogicalOperands(node.left, operator),
      ...flattenLogicalOperands(node.right, operator),
    ];
  }
  return [node];
}

/**
 * Extract the target node checked against null or undefined.
 * @param node Candidate expression node.
 * @param operators Allowed comparison operators.
 * @returns Kind and target node when matched, otherwise null.
 */
interface NullishCheckMatch {
  kind: "null" | "undefined";
  target: TSESTree.Node;
}

function extractNullishCheck(
  node: TSESTree.Node,
  operators: ReadonlySet<string>,
): NullishCheckMatch | null {
  if (
    node.type !== AST_NODE_TYPES.BinaryExpression ||
    !operators.has(node.operator)
  ) {
    return null;
  }

  const { left, right } = node;
  if (right.type === AST_NODE_TYPES.Literal && right.value === null) {
    return { kind: "null", target: left };
  }
  if (left.type === AST_NODE_TYPES.Literal && left.value === null) {
    return { kind: "null", target: right };
  }
  if (right.type === AST_NODE_TYPES.Identifier && right.name === "undefined") {
    return { kind: "undefined", target: left };
  }
  if (left.type === AST_NODE_TYPES.Identifier && left.name === "undefined") {
    return { kind: "undefined", target: right };
  }

  return null;
}

/**
 * Creates the no-null-undefined-checks rule.
 */
export const noNullUndefinedChecksRule = ESLintUtils.RuleCreator(
  () => "docs/standards/typescript-design-patterns.md",
)({
  name: "no-null-undefined-checks",
  meta: {
    type: "problem",
    docs: {
      description:
        "Flags checking for both null and undefined on the same value, which indicates a type mismatch. null and undefined are different types in TypeScript.",
    },
    messages: {
      checksBoth:
        "Checking for both null and undefined suggests a type mismatch. Simplify the type: use `T | null` for nullable values, or `T | undefined` for optional values. If both are genuinely in the type, use `x == null` or `x != null` which covers both in a single check.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context: TSESLint.RuleContext<"checksBoth", []>) {
    const { sourceCode } = context;

    return {
      LogicalExpression(node: TSESTree.LogicalExpression): void {
        if (node.operator !== "||" && node.operator !== "&&") {
          return;
        }
        // Only evaluate the outermost node of an associative chain.
        if (
          node.parent.type === AST_NODE_TYPES.LogicalExpression &&
          node.parent.operator === node.operator
        ) {
          return;
        }

        const operators =
          node.operator === "||" ? ALL_OPERATORS : NEQ_OPERATORS;
        const operands = flattenLogicalOperands(node, node.operator);
        const nullTargets = new Set<string>();
        const undefinedTargets = new Set<string>();

        for (const operand of operands) {
          const match = extractNullishCheck(operand, operators);
          if (match === null) {
            continue;
          }
          const normalized = sourceCode
            .getText(match.target)
            .replace(/\s+/g, "");
          if (match.kind === "null") {
            nullTargets.add(normalized);
          } else {
            undefinedTargets.add(normalized);
          }
        }

        for (const target of nullTargets) {
          if (undefinedTargets.has(target)) {
            context.report({
              node,
              messageId: "checksBoth",
            });
            break;
          }
        }
      },
    };
  },
});

/**
 * Creates the rule configuration for the null/undefined checks rule.
 * @returns ESLint rule configuration.
 */
export function createNullUndefinedChecksRules(): Record<string, "error"> {
  return {
    "@reasonabletech/no-null-undefined-checks": "error",
  };
}
