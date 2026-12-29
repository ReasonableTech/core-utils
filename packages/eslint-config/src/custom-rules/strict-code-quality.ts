/**
 * Strict code quality rule definitions for ReasonableTech projects.
 *
 * Enforces consistent async/await usage inside async functions and requires
 * targeted, explained `eslint-disable` directives.
 */

import {
  AST_NODE_TYPES,
  ESLintUtils,
  type TSESTree,
} from "@typescript-eslint/utils";
import type { Linter } from "eslint";

const DOCS_URL = "docs/standards/typescript-standards.md";
const MIN_DISABLE_REASON_LENGTH = 10;

const FUNCTION_NODE_TYPES = new Set<AST_NODE_TYPES>([
  AST_NODE_TYPES.FunctionDeclaration,
  AST_NODE_TYPES.FunctionExpression,
  AST_NODE_TYPES.ArrowFunctionExpression,
]);

/**
 * Forbids mixing `.then()`, `.catch()`, and `.finally()` inside async functions.
 */
export const noMixedAsyncPatternsRule = ESLintUtils.RuleCreator(() => DOCS_URL)(
  {
    name: "no-mixed-async-patterns",
    meta: {
      type: "problem",
      docs: {
        description:
          "Forbids mixing .then()/.catch()/.finally() inside async functions.",
      },
      messages: {
        mixedAsync:
          "Do not mix .{{method}}() with async/await inside an async function. Use await and try/catch/finally instead.",
      },
      schema: [],
    },
    defaultOptions: [],
    create(context) {
      const { sourceCode } = context;

      return {
        CallExpression(node: TSESTree.CallExpression): void {
          if (
            node.callee.type !== AST_NODE_TYPES.MemberExpression ||
            node.callee.computed ||
            node.callee.property.type !== AST_NODE_TYPES.Identifier
          ) {
            return;
          }
          const method = node.callee.property.name;
          if (method !== "then" && method !== "catch" && method !== "finally") {
            return;
          }

          const ancestors = sourceCode.getAncestors(node);
          for (let i = ancestors.length - 1; i >= 0; i -= 1) {
            const ancestor = ancestors[i];
            if (FUNCTION_NODE_TYPES.has(ancestor.type)) {
              if (
                (ancestor.type === AST_NODE_TYPES.FunctionDeclaration ||
                  ancestor.type === AST_NODE_TYPES.FunctionExpression ||
                  ancestor.type === AST_NODE_TYPES.ArrowFunctionExpression) &&
                ancestor.async
              ) {
                context.report({
                  node,
                  messageId: "mixedAsync",
                  data: { method },
                });
              }
              return;
            }
          }
        },
      };
    },
  },
);

/**
 * Forbids blanket `eslint-disable` comments and requires a meaningful reason.
 */
export const requireEslintDisableReasonRule = ESLintUtils.RuleCreator(
  () => DOCS_URL,
)({
  name: "require-eslint-disable-reason",
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbids blanket eslint-disable comments and requires a meaningful reason on every disable directive.",
    },
    messages: {
      blanketDisable:
        "Never use blanket eslint-disable without naming specific rule(s).",
      missingReason:
        "eslint-disable requires an explanation: append '-- <reason>' (at least 10 chars) or add a preceding '// Reason: <explanation>' comment.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const { sourceCode } = context;

    function hasPrecedingReasonComment(
      comments: TSESTree.Comment[],
      targetComment: TSESTree.Comment,
    ): boolean {
      return comments.some((candidate) => {
        if (
          candidate.loc.end.line < targetComment.loc.start.line - 2 ||
          candidate.loc.end.line >= targetComment.loc.start.line
        ) {
          return false;
        }
        const trimmed = candidate.value.trim();
        const match = /^reason:\s*(.+)$/i.exec(trimmed);
        return (
          match !== null &&
          match[1].replace(/\s+/g, "").length >= MIN_DISABLE_REASON_LENGTH
        );
      });
    }

    return {
      Program(): void {
        const comments = sourceCode.getAllComments();
        for (const comment of comments) {
          const text = comment.value.trim();
          const directiveMatch =
            /^eslint-disable(?:-next-line|-line)?(?=\s|$|--)/.exec(text);
          if (directiveMatch === null) {
            continue;
          }

          const remainder = text.slice(directiveMatch[0].length);
          const dashIndex = remainder.indexOf("--");
          const ruleList = (
            dashIndex === -1 ? remainder : remainder.slice(0, dashIndex)
          ).trim();

          if (ruleList.length === 0) {
            context.report({
              loc: comment.loc,
              messageId: "blanketDisable",
            });
            continue;
          }

          const inlineReason =
            dashIndex === -1 ? "" : remainder.slice(dashIndex + 2).trim();
          const hasInlineReason =
            inlineReason.replace(/\s+/g, "").length >=
            MIN_DISABLE_REASON_LENGTH;

          if (
            !hasInlineReason &&
            !hasPrecedingReasonComment(comments, comment)
          ) {
            context.report({
              loc: comment.loc,
              messageId: "missingReason",
            });
          }
        }
      },
    };
  },
});

/**
 * Creates rule configuration for mixed async pattern detection.
 * @returns ESLint rule record.
 */
export function createMixedAsyncPatternsRules(): Linter.RulesRecord {
  return {
    "@reasonabletech/no-mixed-async-patterns": "error",
  };
}

/**
 * Creates rule configuration requiring reasons on eslint-disable directives.
 * @returns ESLint rule record.
 */
export function createRequireDisableReasonRules(): Linter.RulesRecord {
  return {
    "@reasonabletech/require-eslint-disable-reason": "error",
  };
}
