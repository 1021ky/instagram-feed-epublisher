/**
 * @file テスト規約カスタム Oxlint プラグイン（`oxlint-plugin-testing.mjs`）の `RuleTester` による単体テスト。
 *
 * Vitest 組み込みルール等の設定（`.oxlintrc.json`）が期待どおり発火するかを確かめる
 * `oxlint 設定テスト` はリポジトリに置かず、設定変更時に使い捨てで実施して PR 本文へ記録する方針（#182）。
 */
import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import { rules } from "./oxlint-plugin-testing.mjs";

/** RuleTester の動的スイート名を Vitest の describe へ委譲するためのエイリアス */
const registerSuite = describe;
RuleTester.describe = (text: string, fn: () => void) => {
  const label =
    text === "valid"
      ? "正常系（許可されるコード）"
      : text === "invalid"
        ? "異常系（違反として検出されるコード）"
        : text;
  return registerSuite(label, fn);
};
RuleTester.it = it;

/** TypeScript / TSX 構文でテスト規約ルールを検証するための Oxlint RuleTester インスタンス */
const ruleTester = new RuleTester({
  languageOptions: {
    sourceType: "module",
    parserOptions: {
      lang: "tsx",
    },
  },
});

describe("テスト規約カスタム Oxlint プラグイン (oxlint-plugin-testing)", () => {
  ruleTester.run(
    "日本語テストタイトル必須ルール (require-japanese-test-title)",
    rules["require-japanese-test-title"],
    {
      valid: [
        {
          name: "日本語の describe / it / test タイトルを許可する",
          code: [
            'describe("Instagram フィード取得 (fetchMedia)", () => {',
            '  it("正常応答時に投稿一覧を返すこと", () => {});',
            '  test("空配列でも例外を投げないこと", () => {});',
            "});",
          ].join("\n"),
        },
        {
          name: "Playwright の test.describe・test.describe.serial・test.step の日本語タイトルを許可する",
          code: [
            'test.describe("Step 1: ハッシュタグ自動補完", () => {',
            '  test.describe.serial("連続操作フロー", () => {',
            '    test("候補チップ選択で入力欄へ反映されること", async () => {',
            '      await test.step("チップをクリックする", async () => {});',
            "    });",
            "  });",
            "});",
          ].join("\n"),
        },
        {
          name: "日本語を含む it.each / test.each / describe.each / it.for / it.skipIf タイトルを許可する",
          code: [
            'describe.each([1])("スイート $0 の検証", () => {',
            '  it.each([{ label: "空文字" }])("入力 $label で既定値を返すこと", () => {});',
            '  test.each([1])("件数 $0 を返すこと", () => {});',
            '  it.each`val\n${1}`("タグ付きテーブルで検証すること", () => {});',
            '  it.for([1])("値 $0 を検証すること", () => {});',
            '  it.skipIf(false)("条件付きテストを実行すること", () => {});',
            "});",
          ].join("\n"),
        },
        {
          name: "日本語を含むテンプレートリテラルタイトルを許可する",
          code: "it(`入力 ${label} の変換結果が一致すること`, () => {});",
        },
        {
          name: "正規表現の .test() や Playwright の設定メソッドは対象外とする",
          code: [
            'const matched = /^[a-z]+$/.test("english");',
            'test.use({ locale: "en-US" });',
            'test.describe.configure({ mode: "serial" });',
            "describe(dynamicTitle, () => {});",
          ].join("\n"),
        },
      ],
      invalid: [
        {
          name: "英語のみの describe タイトルを禁止する",
          code: 'describe("resolveInstagramAccessToken", () => {});',
          errors: [{ message: /Test and suite titles must be written in Japanese/ }],
        },
        {
          name: "英語のみの it / test タイトルを禁止する",
          code: [
            'it("returns items on success", () => {});',
            'test("renders login button", () => {});',
          ].join("\n"),
          errors: [
            { message: /Test and suite titles must be written in Japanese/ },
            { message: /Test and suite titles must be written in Japanese/ },
          ],
        },
        {
          name: "Playwright の test.describe・test.describe.serial・test.step の英語タイトルを禁止する",
          code: [
            'test.describe("Top page smoke test", () => {',
            '  test.describe.serial("Sequential flow", () => {',
            '    test.step("fill login form", async () => {});',
            "  });",
            "});",
          ].join("\n"),
          errors: [
            { message: /Test and suite titles must be written in Japanese/ },
            { message: /Test and suite titles must be written in Japanese/ },
            { message: /Test and suite titles must be written in Japanese/ },
          ],
        },
        {
          name: "日本語を含まない it.each / describe.each / test.each タイトルテンプレートを禁止する",
          code: [
            'describe.each([1])("suite %s", () => {',
            '  it.each([{ label: "空文字" }])("$label", () => {});',
            '  test.each([1])("handles case %s", () => {});',
            "});",
          ].join("\n"),
          errors: [
            { message: /Test and suite titles must be written in Japanese/ },
            { message: /Test and suite titles must be written in Japanese/ },
            { message: /Test and suite titles must be written in Japanese/ },
          ],
        },
        {
          name: "日本語を含まない静的・補間付きテンプレートリテラルタイトルを禁止する",
          code: [
            "it(`english static template`, () => {});",
            "it(`returns ${count} items`, () => {});",
          ].join("\n"),
          errors: [
            { message: /Test and suite titles must be written in Japanese/ },
            { message: /Test and suite titles must be written in Japanese/ },
          ],
        },
        {
          name: "修飾子付きテスト (concurrent / skipIf) の英語タイトルを禁止する",
          code: [
            'it.concurrent("runs concurrently", () => {});',
            'it.skipIf(cond)("conditional test", () => {});',
          ].join("\n"),
          errors: [
            { message: /Test and suite titles must be written in Japanese/ },
            { message: /Test and suite titles must be written in Japanese/ },
          ],
        },
      ],
    },
  );

  ruleTester.run("一時採番プレフィックス禁止ルール (no-temp-test-id)", rules["no-temp-test-id"], {
    valid: [
      {
        name: "一時採番を含まない通常の日本語テストタイトルを許可する",
        code: [
          'describe("Instagram フィード取得の結合テスト", () => {',
          '  it("HTTP-200 応答を正常に処理すること", () => {});',
          '  it("PUT-リクエストと LIMIT-超過を検証すること", () => {});',
          '  it("UTC-09:00 のタイムゾーン変換を検証すること", () => {});',
          '  test("E2E テストの主要導線が動作すること", () => {});',
          "});",
        ].join("\n"),
      },
      {
        name: "正規表現の .test() 引数は対象外とする",
        code: 'const ok = /^UT-/.test("UT-1");',
      },
    ],
    invalid: [
      {
        name: "UT- プレフィックス付きの describe / it タイトルを禁止する",
        code: [
          'describe("UT-1: トークン解決", () => {',
          '  it("UT-01: 正常系レスポンスを返すこと", () => {});',
          "});",
        ].join("\n"),
        errors: [
          { message: /Temporary test ID prefix `UT-` is forbidden/ },
          { message: /Temporary test ID prefix `UT-` is forbidden/ },
        ],
      },
      {
        name: "IT- / TC- / E2E- および小文字プレフィックスを禁止する",
        code: [
          'it("IT-2: API 結合検証", () => {});',
          'test("TC-03: 境界値検証", () => {});',
          'test.describe("E2E-1: ログイン画面", () => {});',
          'it("ut-99: 小文字の一時採番", () => {});',
        ].join("\n"),
        errors: [
          { message: /Temporary test ID prefix `IT-` is forbidden/ },
          { message: /Temporary test ID prefix `TC-` is forbidden/ },
          { message: /Temporary test ID prefix `E2E-` is forbidden/ },
          { message: /Temporary test ID prefix `ut-` is forbidden/ },
        ],
      },
      {
        name: "it.each タイトルやテンプレートリテラル内の一時採番を禁止する",
        code: [
          'it.each([1])("【TC-10】パラメータ $0 の確認", () => {});',
          "it(`UT-${n}: テンプレート内の一時採番`, () => {});",
        ].join("\n"),
        errors: [
          { message: /Temporary test ID prefix `TC-` is forbidden/ },
          { message: /Temporary test ID prefix `UT-` is forbidden/ },
        ],
      },
    ],
  });

  ruleTester.run(
    "node:fs/promises モック禁止ルール (no-fs-promises-mock)",
    rules["no-fs-promises-mock"],
    {
      valid: [
        {
          name: "システム境界（外部 API クライアント・認証クライアント）の vi.mock / vi.doMock を許可する",
          code: [
            'vi.mock("@/lib/instagram/internal/graph-client", () => ({ fetchMedia: vi.fn() }));',
            'vi.doMock("@/lib/auth-client", () => ({}));',
          ].join("\n"),
        },
        {
          name: "実ファイルシステム操作のための node:fs/promises 通常 import を許可する",
          code: 'import { mkdtemp, rm } from "node:fs/promises";',
        },
      ],
      invalid: [
        {
          name: 'vi.mock("node:fs/promises", ...) を禁止する',
          code: 'vi.mock("node:fs/promises", () => ({ writeFile: vi.fn() }));',
          errors: [{ message: /Mocking `node:fs\/promises` via `vi\.mock\(\)` is forbidden/ }],
        },
        {
          name: 'vi.mock("fs/promises", ...) を禁止する',
          code: 'vi.mock("fs/promises", () => ({ readFile: vi.fn() }));',
          errors: [{ message: /Mocking `fs\/promises` via `vi\.mock\(\)` is forbidden/ }],
        },
        {
          name: 'vi.doMock("node:fs/promises") および vi.doMock("fs/promises") を禁止する',
          code: ['vi.doMock("node:fs/promises", () => ({}));', 'vi.doMock("fs/promises");'].join(
            "\n",
          ),
          errors: [
            { message: /Mocking `node:fs\/promises` via `vi\.doMock\(\)` is forbidden/ },
            { message: /Mocking `fs\/promises` via `vi\.doMock\(\)` is forbidden/ },
          ],
        },
        {
          name: "テンプレートリテラルおよび import(...) 形式での node:fs/promises モックを禁止する",
          code: [
            "vi.mock(`node:fs/promises`, () => ({}));",
            'vi.mock(import("node:fs/promises"), () => ({}));',
            'vi.doMock(import("fs/promises"), () => ({}));',
          ].join("\n"),
          errors: [
            { message: /Mocking `node:fs\/promises` via `vi\.mock\(\)` is forbidden/ },
            { message: /Mocking `node:fs\/promises` via `vi\.mock\(\)` is forbidden/ },
            { message: /Mocking `fs\/promises` via `vi\.doMock\(\)` is forbidden/ },
          ],
        },
      ],
    },
  );

  ruleTester.run(
    "グローバル fetch 直接モック禁止ルール (no-global-fetch-mock)",
    rules["no-global-fetch-mock"],
    {
      valid: [
        {
          name: "MSW の http.get・mswServer.use・mswWorker.use の利用を許可する",
          code: [
            'mswServer.use(http.get("https://graph.instagram.com/me", () => HttpResponse.json({ id: "1" })));',
            'mswWorker.use(http.post("/api/user/delete", () => HttpResponse.json({ ok: true })));',
          ].join("\n"),
        },
        {
          name: "通常の fetch 呼び出しや別オブジェクトの fetch プロパティ代入を許可する",
          code: ['const res = await fetch("https://example.com");', "client.fetch = vi.fn();"].join(
            "\n",
          ),
        },
        {
          name: "fetch 以外の stubGlobal / defineProperty / spyOn を許可する",
          code: [
            'vi.stubGlobal("ResizeObserver", MockObserver);',
            'Object.defineProperty(globalThis, "crypto", { value: mockCrypto });',
            'vi.spyOn(console, "warn").mockImplementation(() => {});',
          ].join("\n"),
        },
      ],
      invalid: [
        {
          name: "globalThis.fetch / window.fetch / global.fetch / self.fetch への直接代入を禁止する",
          code: [
            "globalThis.fetch = vi.fn();",
            'globalThis["fetch"] = vi.fn();',
            "globalThis[`fetch`] = vi.fn();",
            "window.fetch = vi.fn();",
            "global.fetch = vi.fn();",
            "self.fetch = vi.fn();",
            "fetch = vi.fn();",
          ].join("\n"),
          errors: [
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
          ],
        },
        {
          name: 'vi.stubGlobal("fetch", ...) および vitest.stubGlobal("fetch", ...) を禁止する',
          code: ['vi.stubGlobal("fetch", vi.fn());', "vitest.stubGlobal(`fetch`, vi.fn());"].join(
            "\n",
          ),
          errors: [
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
          ],
        },
        {
          name: 'Object.defineProperty(globalThis, "fetch", ...) を禁止する',
          code: 'Object.defineProperty(globalThis, "fetch", { value: vi.fn() });',
          errors: [{ message: /Direct mocking or reassignment of global `fetch` is forbidden/ }],
        },
        {
          name: 'vi.spyOn(globalThis, "fetch") および vitest.spyOn(window, "fetch") を禁止する',
          code: ['vi.spyOn(globalThis, "fetch");', 'vitest.spyOn(window, "fetch");'].join("\n"),
          errors: [
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
            { message: /Direct mocking or reassignment of global `fetch` is forbidden/ },
          ],
        },
      ],
    },
  );
});
