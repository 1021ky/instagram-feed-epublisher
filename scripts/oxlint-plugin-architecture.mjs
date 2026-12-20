/**
 * @file 依存境界ルール（eslint-plugin-boundaries / import/no-nodejs-modules）では表現できない AST・コメント固有のアーキテクチャ規約（バレル `export *` 禁止・`@file` ヘッダ必須・TSDoc/JSDoc 必須・BFF Route Handler の `catch` 内生エラー JSON 禁止）を強制するカスタム Oxlint JS プラグイン。
 */

const TEST_OR_DECLARATION_FILE_PATTERN =
  /\.(?:test|browser\.test|spec)\.[cm]?[jt]sx?$|\.d\.[cm]?ts$/;
const INDEX_FILE_PATTERN = /(?:^|\/)index(?:\.server)?\.tsx?$/;
const LEADING_JSDOC_PATTERN = /^\/\*\*([\s\S]*?)\*\//;
const FILE_TAG_PATTERN = /@file[ \t]+\S/;
const BFF_API_ROUTE_PATTERN = /\/app\/api\/.+\/route\.tsx?$/;
const AUTH_API_ROUTE_PATTERN = /\/app\/api\/auth\//;

/**
 * ファイルパス区切り文字を POSIX 形式（`/`）へ正規化する。
 */
function normalizePath(filename) {
  return String(filename ?? "").replaceAll("\\", "/");
}

/**
 * テストファイルまたは型宣言ファイルかどうかを判定する。
 */
function isTestOrDeclarationFile(filename) {
  return TEST_OR_DECLARATION_FILE_PATTERN.test(filename);
}

/**
 * ファイルが Better Auth 管理下を除く BFF Route Handler 実装ファイルかどうかを判定する。
 */
function isBffApiRouteFile(filename) {
  return (
    !isTestOrDeclarationFile(filename) &&
    BFF_API_ROUTE_PATTERN.test(filename) &&
    !AUTH_API_ROUTE_PATTERN.test(filename)
  );
}

/**
 * オブジェクトリテラルに `error` プロパティが含まれるかを判定する。
 */
function hasErrorProperty(node) {
  if (!node || node.type !== "ObjectExpression") {
    return false;
  }
  return node.properties.some(
    (prop) =>
      prop.type === "Property" &&
      !prop.computed &&
      ((prop.key.type === "Identifier" && prop.key.name === "error") ||
        (prop.key.type === "Literal" && prop.key.value === "error")),
  );
}

/**
 * 対象ノード（export 修飾がある場合は親の Export 宣言）の直前に、
 * `@file` ヘッダではない有効な JSDoc コメント（`/** ... *\/`）が存在するか判定する。
 */
function hasPrecedingJsDoc(sourceCode, node) {
  const target =
    node.parent?.type === "ExportNamedDeclaration" ||
    node.parent?.type === "ExportDefaultDeclaration"
      ? node.parent
      : node;

  const comments = sourceCode.getCommentsBefore(target);
  if (!Array.isArray(comments) || comments.length === 0) {
    return false;
  }

  const lastComment = comments[comments.length - 1];
  if (lastComment.type !== "Block" || !lastComment.value.startsWith("*")) {
    return false;
  }
  if (FILE_TAG_PATTERN.test(lastComment.value)) {
    return false;
  }

  const bodyText = lastComment.value
    .replace(/^\*+|\*+$/g, "")
    .replace(/^\s*\*\s?/gm, "")
    .trim();
  return bodyText.length > 0;
}

/**
 * 式ノードが関数式またはアロー関数式かどうかを判定する。
 */
function isFunctionInitializer(initNode) {
  return initNode?.type === "ArrowFunctionExpression" || initNode?.type === "FunctionExpression";
}

/**
 * MethodDefinition のキーから表示用のメソッド識別子を取得する。
 */
function getMethodLabel(node) {
  if (node.kind === "constructor") {
    return "constructor";
  }
  if (node.key?.type === "Identifier") {
    return node.key.name;
  }
  if (node.key?.type === "Literal") {
    return String(node.key.value);
  }
  return "<computed>";
}

/** @type {Record<string, import("oxlint").Rule>} */
export const rules = {
  "no-wildcard-reexport": {
    meta: {
      type: "problem",
      docs: {
        description:
          "Disallow wildcard re-exports (`export * from ...`) in barrel files (`index.ts` / `index.server.ts`). Use explicit named exports to keep Public APIs intentional.",
      },
    },
    create(context) {
      const filename = normalizePath(context.filename);
      if (!INDEX_FILE_PATTERN.test(filename)) {
        return {};
      }

      return {
        ExportAllDeclaration(node) {
          context.report({
            node,
            message:
              "Wildcard re-export (`export *`) is forbidden in barrel `index.ts` / `index.server.ts` files. Export only the intended Public API symbols explicitly.",
          });
        },
      };
    },
  },

  "require-file-header": {
    meta: {
      type: "problem",
      docs: {
        description:
          "Require a leading JSDoc comment containing a non-empty `@file` description at the top of implementation files.",
      },
    },
    create(context) {
      const filename = normalizePath(context.filename);
      if (isTestOrDeclarationFile(filename)) {
        return {};
      }

      return {
        Program(node) {
          const rawText = context.sourceCode.getText().trimStart();
          const leadingJsDoc = LEADING_JSDOC_PATTERN.exec(rawText);
          if (!leadingJsDoc || !FILE_TAG_PATTERN.test(leadingJsDoc[1])) {
            context.report({
              node,
              loc: { line: 1, column: 0 },
              message:
                "Implementation files must start with a JSDoc header containing `@file <concise description of the file's role>`.",
            });
          }
        },
      };
    },
  },

  "require-jsdoc": {
    meta: {
      type: "suggestion",
      docs: {
        description:
          "Require a preceding TSDoc/JSDoc comment on functions, interfaces, type aliases, classes, and module-level arrow/function constants regardless of export visibility.",
      },
    },
    create(context) {
      const filename = normalizePath(context.filename);
      if (isTestOrDeclarationFile(filename)) {
        return {};
      }

      const { sourceCode } = context;

      /**
       * 指定ノードの直前に TSDoc/JSDoc が無い場合に違反を報告する。
       */
      function checkDeclaration(node, kindLabel, name, reportNode = node) {
        if (!hasPrecedingJsDoc(sourceCode, node)) {
          context.report({
            node: reportNode,
            message: `${kindLabel} \`${name}\` must have a preceding TSDoc/JSDoc comment.`,
          });
        }
      }

      return {
        FunctionDeclaration(node) {
          const name = node.id?.name ?? "<default>";
          checkDeclaration(node, "Function", name, node.id ?? node);
        },
        TSInterfaceDeclaration(node) {
          checkDeclaration(node, "Interface", node.id.name, node.id);
        },
        TSTypeAliasDeclaration(node) {
          checkDeclaration(node, "Type alias", node.id.name, node.id);
        },
        ClassDeclaration(node) {
          const name = node.id?.name ?? "<default>";
          checkDeclaration(node, "Class", name, node.id ?? node);
        },
        MethodDefinition(node) {
          checkDeclaration(node, "Method", getMethodLabel(node), node.key ?? node);
        },
        VariableDeclaration(node) {
          const isModuleTopLevel =
            node.parent?.type === "Program" ||
            (node.parent?.type === "ExportNamedDeclaration" &&
              node.parent.parent?.type === "Program");
          if (!isModuleTopLevel) {
            return;
          }
          for (const declarator of node.declarations) {
            if (isFunctionInitializer(declarator.init)) {
              const name =
                declarator.id?.type === "Identifier" ? declarator.id.name : "<anonymous>";
              checkDeclaration(node, "Function", name, declarator.id ?? declarator);
            }
          }
        },
        ExportDefaultDeclaration(node) {
          if (isFunctionInitializer(node.declaration)) {
            checkDeclaration(node, "Function", "<default>", node);
          }
        },
      };
    },
  },

  "no-raw-error-json-in-api-route": {
    meta: {
      type: "problem",
      docs: {
        description:
          "Disallow hand-written `NextResponse.json({ error: ... })` inside `catch` blocks of BFF Route Handlers. Use `toApiErrorResponse` from `@/lib/http/index.server` instead.",
      },
    },
    create(context) {
      const filename = normalizePath(context.filename);
      if (!isBffApiRouteFile(filename)) {
        return {};
      }

      let catchDepth = 0;

      return {
        CatchClause() {
          catchDepth += 1;
        },
        "CatchClause:exit"() {
          catchDepth -= 1;
        },
        CallExpression(node) {
          if (catchDepth <= 0) {
            return;
          }
          const callee = node.callee;
          const isNextResponseJson =
            callee &&
            callee.type === "MemberExpression" &&
            !callee.computed &&
            callee.object.type === "Identifier" &&
            callee.object.name === "NextResponse" &&
            callee.property.type === "Identifier" &&
            callee.property.name === "json";

          if (isNextResponseJson && hasErrorProperty(node.arguments[0])) {
            context.report({
              node,
              message:
                "BFF Route Handler must not hand-write `NextResponse.json({ error: ... })` inside `catch`. Delegate error logging and status mapping to `toApiErrorResponse` from `@/lib/http/index.server`.",
            });
          }
        },
      };
    },
  },
};

export default {
  meta: {
    name: "architecture",
  },
  rules,
};
