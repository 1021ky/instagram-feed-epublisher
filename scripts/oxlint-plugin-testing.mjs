/**
 * @file テストコード（Vitest `*.test.{ts,tsx}` および Playwright `e2e/*.spec.ts`）における
 * 表記規約（日本語タイトル必須・一時採番 `UT-`/`IT-`/`TC-`/`E2E-` 禁止）、
 * 古典派モック規約（`node:fs/promises` / `fs/promises` モック禁止）、および
 * HTTP モック統一規約（`globalThis.fetch` 等の直接モック禁止・MSW 使用強制）を強制するカスタム Oxlint JS プラグイン。
 */

/** テストタイトルに日本語が含まれているかを判定する正規表現（ひらがな・カタカナ・漢字） */
const JAPANESE_CHAR_PATTERN = /[\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF]/;

/** テストタイトルへの混入を禁止する一時管理番号プレフィックスの正規表現 */
const TEMP_TEST_ID_PATTERN = /(?<![A-Za-z0-9_-])(?:UT|IT|TC|E2E)-/i;

/** テスト・スイート定義のルート識別子集合 */
const TEST_ROOT_IDENTIFIERS = new Set(["describe", "it", "test", "suite"]);

/** 第 1 引数にタイトルを受け取るテスト・スイート修飾子集合 */
const DIRECT_TEST_MODIFIERS = new Set([
  "describe",
  "only",
  "skip",
  "todo",
  "concurrent",
  "sequential",
  "serial",
  "parallel",
  "fixme",
  "fails",
  "fail",
  "shuffle",
  "step",
]);

/** 引数またはタグ付きテンプレートを受け取り、返り値の呼び出しでタイトルを受け取る修飾子集合 */
const PARAMETERIZED_TEST_MODIFIERS = new Set(["each", "for", "skipIf", "runIf"]);

/** モックを禁止するファイルシステム Promise モジュール識別子集合 */
const FORBIDDEN_FS_PROMISES_MODULES = new Set(["node:fs/promises", "fs/promises"]);

/** `vi` オブジェクト上でモジュールモック登録を行うメソッド名集合 */
const VI_MOCK_METHODS = new Set(["mock", "doMock"]);

/** グローバル `fetch` を保持しうるルート識別子集合 */
const GLOBAL_OBJECT_IDENTIFIERS = new Set(["globalThis", "window", "global", "self"]);

/**
 * AST ノードから補間なしの静的文字列値を抽出する。
 *
 * @param node - AST ノード
 * @returns 静的文字列値、または解決できない場合は `null`
 */
function extractStaticStringValue(node) {
  if (!node) {
    return null;
  }
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? node.quasis[0]?.value.raw ?? null;
  }
  return null;
}

/**
 * AST ノードがグローバルオブジェクト（`globalThis` / `window` / `global` / `self`）識別子か判定する。
 *
 * @param node - AST ノード
 * @returns グローバルオブジェクト識別子であれば `true`
 */
function isGlobalObjectIdentifier(node) {
  return node?.type === "Identifier" && GLOBAL_OBJECT_IDENTIFIERS.has(node.name);
}

/**
 * メンバー式のプロパティ名が静的に `"fetch"` かどうかを判定する。
 *
 * ドット記法（`.fetch`）・文字列リテラル添字（`["fetch"]`）・補間なしテンプレート（`` [`fetch`] ``）に対応する。
 *
 * @param node - MemberExpression ノード
 * @returns プロパティ名が静的に `"fetch"` であれば `true`
 */
function isFetchMemberProperty(node) {
  if (!node.computed) {
    return node.property?.type === "Identifier" && node.property.name === "fetch";
  }
  return extractStaticStringValue(node.property) === "fetch";
}

/**
 * 呼び出し式ノードの callee が Vitest / Playwright のテストまたはスイート定義かどうかを判定する。
 *
 * `describe` / `it` / `test` / `suite` 本体に加え、`test.describe`・`it.each(...)`・
 * `describe.each(...)`・`it.skipIf(...).each(...)`・`test.step` 等のチェーン形式を再帰的に判定する。
 *
 * @param callee - CallExpression の callee ノード
 * @returns テスト・スイート定義の呼び出しであれば `true`
 */
function isTestDefinitionCallee(callee) {
  if (!callee) {
    return false;
  }

  if (callee.type === "Identifier") {
    return TEST_ROOT_IDENTIFIERS.has(callee.name);
  }

  if (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property?.type === "Identifier" &&
    DIRECT_TEST_MODIFIERS.has(callee.property.name)
  ) {
    return isTestDefinitionCallee(callee.object);
  }

  if (callee.type === "CallExpression" || callee.type === "TaggedTemplateExpression") {
    const innerCallee = callee.type === "CallExpression" ? callee.callee : callee.tag;
    if (
      innerCallee?.type === "MemberExpression" &&
      !innerCallee.computed &&
      innerCallee.property?.type === "Identifier" &&
      PARAMETERIZED_TEST_MODIFIERS.has(innerCallee.property.name)
    ) {
      return isTestDefinitionCallee(innerCallee.object);
    }
  }

  return false;
}

/**
 * テストタイトル引数の AST ノードから静的テキストを抽出する。
 *
 * 文字列リテラルおよびテンプレートリテラル（補間を含む場合は静的リテラル部をスペース結合）を対象とし、
 * 変数参照などの動的式の場合は `null` を返す。
 *
 * @param node - タイトル引数の AST ノード
 * @returns 抽出された静的文字列、または対象外の場合は `null`
 */
function extractStaticTitleText(node) {
  if (!node) {
    return null;
  }

  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }

  if (node.type === "TemplateLiteral") {
    return node.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw).join(" ");
  }

  return null;
}

/**
 * `vi.mock(...)` / `vi.doMock(...)` の第 1 引数から静的なモジュール識別子を抽出する。
 *
 * 文字列リテラル、補間のないテンプレートリテラル、および `import("...")` 形式に対応する。
 *
 * @param node - モジュール指定子を表す AST ノード
 * @returns モジュール識別子文字列、または静的に解決できない場合は `null`
 */
function extractStaticModuleSpecifier(node) {
  if (!node) {
    return null;
  }

  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }

  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? node.quasis[0]?.value.raw ?? null;
  }

  if (node.type === "ImportExpression") {
    return extractStaticModuleSpecifier(node.source);
  }

  return null;
}

/**
 * テストコード規約を検証する Oxlint カスタムルール定義マップ。
 */
/** @type {Record<string, import("oxlint").Rule>} */
export const rules = {
  "require-japanese-test-title": {
    meta: {
      type: "problem",
      docs: {
        description:
          "Require test and suite titles (`describe`, `it`, `test`, `test.describe`, `*.each`, etc.) to contain at least one Japanese character.",
      },
    },
    /**
     * テスト・スイート定義のタイトルに日本語文字が含まれているかを検査するビジターを生成する。
     */
    create(context) {
      return {
        /**
         * テスト・スイート定義の CallExpression を検査し、日本語を含まないタイトルを報告する。
         */
        CallExpression(node) {
          if (!isTestDefinitionCallee(node.callee)) {
            return;
          }

          const titleNode = node.arguments[0];
          const titleText = extractStaticTitleText(titleNode);
          if (titleText === null) {
            return;
          }

          if (!JAPANESE_CHAR_PATTERN.test(titleText)) {
            context.report({
              node: titleNode,
              message:
                "Test and suite titles must be written in Japanese (at least one hiragana, katakana, or kanji character is required).",
            });
          }
        },
      };
    },
  },

  "no-temp-test-id": {
    meta: {
      type: "problem",
      docs: {
        description:
          "Disallow temporary test case ID prefixes (`UT-`, `IT-`, `TC-`, `E2E-`) in test and suite titles.",
      },
    },
    /**
     * テスト・スイート定義のタイトルに一時採番プレフィックスが含まれていないかを検査するビジターを生成する。
     */
    create(context) {
      return {
        /**
         * テスト・スイート定義の CallExpression を検査し、`UT-`/`IT-`/`TC-`/`E2E-` を含むタイトルを報告する。
         */
        CallExpression(node) {
          if (!isTestDefinitionCallee(node.callee)) {
            return;
          }

          const titleNode = node.arguments[0];
          const titleText = extractStaticTitleText(titleNode);
          if (titleText === null) {
            return;
          }

          const matched = TEMP_TEST_ID_PATTERN.exec(titleText);
          if (matched) {
            context.report({
              node: titleNode,
              message: `Temporary test ID prefix \`${matched[0]}\` is forbidden in test and suite titles. Describe the behavior in Japanese instead.`,
            });
          }
        },
      };
    },
  },

  "no-fs-promises-mock": {
    meta: {
      type: "problem",
      docs: {
        description:
          "Disallow mocking `node:fs/promises` or `fs/promises` via `vi.mock` / `vi.doMock`. Use a real temporary directory (`mkdtemp`) with cleanup in `finally` instead.",
      },
    },
    /**
     * `vi.mock` / `vi.doMock` による `node:fs/promises`・`fs/promises` モックを検査するビジターを生成する。
     */
    create(context) {
      return {
        /**
         * `vi.mock(...)` / `vi.doMock(...)` 呼び出しを検査し、ファイルシステムモックを報告する。
         */
        CallExpression(node) {
          const { callee } = node;
          if (
            callee?.type !== "MemberExpression" ||
            callee.computed ||
            callee.object?.type !== "Identifier" ||
            (callee.object.name !== "vi" && callee.object.name !== "vitest") ||
            callee.property?.type !== "Identifier" ||
            !VI_MOCK_METHODS.has(callee.property.name)
          ) {
            return;
          }

          const moduleArg = node.arguments[0];
          const specifier = extractStaticModuleSpecifier(moduleArg);
          if (specifier !== null && FORBIDDEN_FS_PROMISES_MODULES.has(specifier)) {
            context.report({
              node: moduleArg,
              message: `Mocking \`${specifier}\` via \`${callee.object.name}.${callee.property.name}()\` is forbidden. Verify file I/O against a real temporary directory (\`mkdtemp\` + \`rm\` in \`finally\`).`,
            });
          }
        },
      };
    },
  },
  "no-global-fetch-mock": {
    meta: {
      type: "problem",
      docs: {
        description:
          "Disallow mocking or reassigning global `fetch` directly in tests. Use MSW (`mswServer.use` / `mswWorker.use` with `http.*` and `HttpResponse.*`) instead.",
      },
    },
    /**
     * グローバル `fetch` への直接代入・`vi.stubGlobal`・`Object.defineProperty`・`vi.spyOn` を検出するビジターを生成する。
     */
    create(context) {
      const message =
        "Direct mocking or reassignment of global `fetch` is forbidden in tests. Use MSW (`mswServer.use` / `mswWorker.use` with `http.*` and `HttpResponse.*`) instead.";

      return {
        /**
         * `globalThis.fetch = ...` / `window.fetch = ...` / `fetch = ...` の直接代入を報告する。
         */
        AssignmentExpression(node) {
          const { left } = node;
          if (left?.type === "Identifier" && left.name === "fetch") {
            context.report({ node: left, message });
            return;
          }
          if (
            left?.type === "MemberExpression" &&
            isGlobalObjectIdentifier(left.object) &&
            isFetchMemberProperty(left)
          ) {
            context.report({ node: left, message });
          }
        },

        /**
         * `vi.stubGlobal("fetch", ...)`・`Object.defineProperty(globalThis, "fetch", ...)`・
         * `vi.spyOn(globalThis, "fetch")` 呼び出しを報告する。
         */
        CallExpression(node) {
          const { callee } = node;
          if (callee?.type !== "MemberExpression" || callee.computed) {
            return;
          }
          const objectName = callee.object?.type === "Identifier" ? callee.object.name : null;
          const propName = callee.property?.type === "Identifier" ? callee.property.name : null;

          if (
            (objectName === "vi" || objectName === "vitest") &&
            propName === "stubGlobal" &&
            extractStaticStringValue(node.arguments[0]) === "fetch"
          ) {
            context.report({ node, message });
            return;
          }

          if (
            objectName === "Object" &&
            propName === "defineProperty" &&
            isGlobalObjectIdentifier(node.arguments[0]) &&
            extractStaticStringValue(node.arguments[1]) === "fetch"
          ) {
            context.report({ node, message });
            return;
          }

          if (
            (objectName === "vi" || objectName === "vitest") &&
            propName === "spyOn" &&
            isGlobalObjectIdentifier(node.arguments[0]) &&
            extractStaticStringValue(node.arguments[1]) === "fetch"
          ) {
            context.report({ node, message });
          }
        },
      };
    },
  },
};

export default {
  meta: {
    name: "testing",
  },
  rules,
};
