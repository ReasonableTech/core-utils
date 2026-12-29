/**
 * Strict type safety rule definitions for ReasonableTech projects.
 *
 * Closes gaps in type safety enforcement by banning inline object literals in
 * callable signatures, untyped Record<string, unknown> options bags, double
 * type assertions through `unknown`, and Promise<unknown> return types.
 */

import {
  AST_NODE_TYPES,
  ESLintUtils,
  type TSESLint,
  type TSESTree,
} from "@typescript-eslint/utils";
import type { Linter } from "eslint";

const DOCS_URL = "docs/standards/typescript-standards.md";

const UNTYPED_BAG_PARAM_NAME =
  /^(options|opts|args|arguments|params|parameters|config|configuration|input|request|req|body|query|props|settings|context|ctx)$/i;

type CallableNode =
  | TSESTree.FunctionDeclaration
  | TSESTree.FunctionExpression
  | TSESTree.ArrowFunctionExpression
  | TSESTree.TSMethodSignature
  | TSESTree.TSCallSignatureDeclaration
  | TSESTree.TSConstructSignatureDeclaration
  | TSESTree.TSFunctionType;

/**
 * Unwrap parameter wrappers to reach the underlying identifier or pattern.
 * @param node Candidate parameter node.
 * @returns Unwrapped parameter node or null.
 */
function unwrapParamPattern(
  node: TSESTree.Node | null | undefined,
): TSESTree.Node | null {
  if (node == null) {
    return null;
  }
  if (node.type === AST_NODE_TYPES.AssignmentPattern) {
    return unwrapParamPattern(node.left);
  }
  if (node.type === AST_NODE_TYPES.RestElement) {
    return unwrapParamPattern(node.argument);
  }
  if (node.type === AST_NODE_TYPES.TSParameterProperty) {
    return unwrapParamPattern(node.parameter);
  }
  return node;
}

/**
 * Walk a TypeScript type AST subtree without descending into nested function types.
 * @param node Type AST node.
 * @param visitor Callback invoked for each visited node.
 */
function walkTypeNode(
  node: TSESTree.Node | null | undefined,
  visitor: (current: TSESTree.Node) => void,
): void {
  if (node == null || node.type === AST_NODE_TYPES.TSFunctionType) {
    return;
  }
  visitor(node);

  if (node.type === AST_NODE_TYPES.TSTypeAnnotation) {
    walkTypeNode(node.typeAnnotation, visitor);
  } else if (node.type === AST_NODE_TYPES.TSTypeReference) {
    if (node.typeArguments != null) {
      for (const param of node.typeArguments.params) {
        walkTypeNode(param, visitor);
      }
    }
  } else if (
    node.type === AST_NODE_TYPES.TSUnionType ||
    node.type === AST_NODE_TYPES.TSIntersectionType
  ) {
    for (const constituent of node.types) {
      walkTypeNode(constituent, visitor);
    }
  } else if (
    node.type === AST_NODE_TYPES.TSArrayType ||
    node.type === AST_NODE_TYPES.TSNamedTupleMember
  ) {
    walkTypeNode(node.elementType, visitor);
  } else if (
    node.type === AST_NODE_TYPES.TSTypeOperator ||
    node.type === AST_NODE_TYPES.TSOptionalType ||
    node.type === AST_NODE_TYPES.TSRestType
  ) {
    walkTypeNode(node.typeAnnotation, visitor);
  } else if (node.type === AST_NODE_TYPES.TSTupleType) {
    for (const elem of node.elementTypes) {
      walkTypeNode(elem, visitor);
    }
  }
}

/**
 * Determine whether a type node is `Record<string, unknown>` or `Record<string, any>`.
 * @param node Type AST node.
 * @returns True when the node matches Record<string, unknown | any>.
 */
function isRecordStringUnknown(node: TSESTree.Node): boolean {
  if (
    node.type !== AST_NODE_TYPES.TSTypeReference ||
    node.typeName.type !== AST_NODE_TYPES.Identifier ||
    node.typeName.name !== "Record" ||
    node.typeArguments?.params.length !== 2
  ) {
    return false;
  }
  const [keyType, valueType] = node.typeArguments.params;
  return (
    keyType.type === AST_NODE_TYPES.TSStringKeyword &&
    (valueType.type === AST_NODE_TYPES.TSUnknownKeyword ||
      valueType.type === AST_NODE_TYPES.TSAnyKeyword)
  );
}

/**
 * Attach a handler to every callable JS/TS signature AST node type.
 * @param checkCallable Handler invoked per callable node.
 * @returns ESLint rule listener map.
 */
function onEveryCallable(
  checkCallable: (node: CallableNode) => void,
): TSESLint.RuleListener {
  return {
    FunctionDeclaration: checkCallable,
    FunctionExpression: checkCallable,
    ArrowFunctionExpression: checkCallable,
    TSMethodSignature: checkCallable,
    TSCallSignatureDeclaration: checkCallable,
    TSConstructSignatureDeclaration: checkCallable,
    TSFunctionType: checkCallable,
  };
}

/**
 * Forbids inline object type literals in callable parameter and return signatures.
 */
export const noInlineObjectTypesRule = ESLintUtils.RuleCreator(() => DOCS_URL)({
  name: "no-inline-object-types",
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbids inline object type literals in function, method, and callable signatures.",
    },
    messages: {
      inlineObjectType:
        "Never use inline object type literals in function or method signatures. Extract a named interface or type alias instead.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const reported = new Set<TSESTree.Node>();

    function checkTypeAnnotation(
      typeAnnotation: TSESTree.TSTypeAnnotation,
    ): void {
      walkTypeNode(typeAnnotation, (current) => {
        if (
          current.type === AST_NODE_TYPES.TSTypeLiteral &&
          current.members.length > 0 &&
          !reported.has(current)
        ) {
          reported.add(current);
          context.report({ node: current, messageId: "inlineObjectType" });
        }
      });
    }

    return onEveryCallable((node) => {
      if (node.returnType != null) {
        checkTypeAnnotation(node.returnType);
      }
      for (const param of node.params) {
        const unwrapped = unwrapParamPattern(param);
        if (
          unwrapped != null &&
          "typeAnnotation" in unwrapped &&
          unwrapped.typeAnnotation?.type === AST_NODE_TYPES.TSTypeAnnotation
        ) {
          checkTypeAnnotation(unwrapped.typeAnnotation);
        }
      }
    });
  },
});

/**
 * Forbids `Record<string, unknown>` on options/args/params parameters and callable returns.
 */
export const noUntypedOptionsBagRule = ESLintUtils.RuleCreator(() => DOCS_URL)({
  name: "no-untyped-options-bag",
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbids Record<string, unknown> on options/args/params parameters and callable return types.",
    },
    messages: {
      untypedParam:
        "Never type parameter '{{name}}' as Record<string, unknown>. Define a named interface with explicit properties or typed overloads.",
      untypedReturn:
        "Never return Record<string, unknown> from a function or method. Define a named response interface instead.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const reported = new Set<TSESTree.Node>();

    return onEveryCallable((node) => {
      if (node.returnType != null) {
        walkTypeNode(node.returnType, (current) => {
          if (isRecordStringUnknown(current) && !reported.has(current)) {
            reported.add(current);
            context.report({ node: current, messageId: "untypedReturn" });
          }
        });
      }

      for (const param of node.params) {
        const unwrapped = unwrapParamPattern(param);
        if (
          unwrapped?.type !== AST_NODE_TYPES.Identifier ||
          !UNTYPED_BAG_PARAM_NAME.test(unwrapped.name) ||
          unwrapped.typeAnnotation == null
        ) {
          continue;
        }
        walkTypeNode(unwrapped.typeAnnotation, (current) => {
          if (isRecordStringUnknown(current) && !reported.has(current)) {
            reported.add(current);
            context.report({
              node: current,
              messageId: "untypedParam",
              data: { name: unwrapped.name },
            });
          }
        });
      }
    });
  },
});

/**
 * Forbids double type assertions through `unknown` (`expr as unknown as T`).
 */
export const noDoubleTypeAssertionRule = ESLintUtils.RuleCreator(
  () => DOCS_URL,
)({
  name: "no-double-type-assertion",
  meta: {
    type: "problem",
    docs: {
      description: "Forbids double type assertions through `unknown`.",
    },
    messages: {
      doubleAssertion:
        "Never use double type assertions ('as unknown as T'). Fix the underlying type contract or use a type guard instead.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    return {
      TSAsExpression(node: TSESTree.TSAsExpression): void {
        if (
          node.expression.type === AST_NODE_TYPES.TSAsExpression &&
          node.expression.typeAnnotation.type ===
            AST_NODE_TYPES.TSUnknownKeyword
        ) {
          context.report({ node, messageId: "doubleAssertion" });
        }
      },
      TSTypeAssertion(node: TSESTree.TSTypeAssertion): void {
        if (
          node.expression.type === AST_NODE_TYPES.TSTypeAssertion &&
          node.expression.typeAnnotation.type ===
            AST_NODE_TYPES.TSUnknownKeyword
        ) {
          context.report({ node, messageId: "doubleAssertion" });
        }
      },
    };
  },
});

/**
 * Forbids `Promise<unknown>` callable return types.
 */
export const noPromiseUnknownRule = ESLintUtils.RuleCreator(() => DOCS_URL)({
  name: "no-promise-unknown",
  meta: {
    type: "problem",
    docs: {
      description: "Forbids Promise<unknown> callable return types.",
    },
    messages: {
      promiseUnknown:
        "Never return Promise<unknown>. Use Promise<void> when the value is unused, or a named response interface.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const reported = new Set<TSESTree.Node>();

    return onEveryCallable((node) => {
      if (node.returnType == null) {
        return;
      }
      walkTypeNode(node.returnType, (current) => {
        if (
          current.type === AST_NODE_TYPES.TSTypeReference &&
          current.typeName.type === AST_NODE_TYPES.Identifier &&
          current.typeName.name === "Promise" &&
          current.typeArguments?.params.length === 1 &&
          current.typeArguments.params[0].type ===
            AST_NODE_TYPES.TSUnknownKeyword &&
          !reported.has(current)
        ) {
          reported.add(current);
          context.report({ node: current, messageId: "promiseUnknown" });
        }
      });
    });
  },
});

/**
 * Creates strict type-safety ESLint rules enforcing named types and safe casts.
 * @returns ESLint rules record for strict type safety.
 */
export function createStrictTypeSafetyRules(): Linter.RulesRecord {
  return {
    "@reasonabletech/no-inline-object-types": "error",
    "@reasonabletech/no-untyped-options-bag": "error",
    "@reasonabletech/no-double-type-assertion": "error",
    "@reasonabletech/no-promise-unknown": "error",
  };
}
