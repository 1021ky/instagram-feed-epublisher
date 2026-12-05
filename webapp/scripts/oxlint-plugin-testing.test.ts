/**
 * @file テスト規約カスタム Oxlint プラグイン（`oxlint-plugin-testing.mjs`）の単体テストおよび
 * `webapp/.oxlintrc.json`（Vitest 組み込みルール・テスト表記規約・`node:fs/promises` モック禁止）の実 CLI スモークテスト。
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { RuleTester } from "oxlint/plugins-dev";
import { beforeAll, describe, expect, it } from "vitest";
import { rules } from "./oxlint-plugin-testing.mjs";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
/** `webapp/` ディレクトリの絶対パス */
const webappDir = path.resolve(import.meta.dirname, "..");
/** リポジトリルートの絶対パス */
const repoRootDir = path.resolve(webappDir, "..");
/** 実 CLI スモークテストで使用する `oxlint` 実行バイナリパス */
const oxlintBinPath = path.join(
  webappDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "oxlint.cmd" : "oxlint",
);

/** RuleTester の動的スイート名を Vitest の describe へ委譲するためのエイリアス */
const registerSuite = describe;
RuleTester.describe = ((text: string, fn: () => void) => {
  const label =
    text === "valid"
      ? "正常系（許可されるコード）"
      : text === "invalid"
        ? "異常系（違反として検出されるコード）"
        : text;
  return registerSuite(label, fn);
}) as typeof RuleTester.describe;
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

/** Oxlint `--format json` が出力する 1 件の診断オブジェクト */
interface OxlintDiagnostic {
  code?: string;
  severity?: string;
  message?: string;
  filename?: string;
}

/** Oxlint `--format json` のルート出力構造 */
interface OxlintJsonReport {
  diagnostics?: OxlintDiagnostic[];
}

/** 実 CLI スモークテストで生成する一時ファイル定義 */
interface SmokeFixture {
  label: string;
  /** `webapp/` からの相対 POSIX パス */
  relativePath: string;
  content: string;
  /** 期待されるエラー診断コード（空配列の場合はエラー 0 件を期待） */
  expectedErrorCodes: readonly string[];
}

/**
 * 指定された作業ディレクトリから実際の `oxlint` CLI を `--format json` で実行し、
 * ファイルパス（`webapp/` 相対の POSIX 形式）ごとのエラー診断一覧を返す。
 */
async function runOxlintCli(
  cwd: string,
  configArgs: string[],
  targetPaths: string[],
): Promise<Map<string, OxlintDiagnostic[]>> {
  let stdout = "";
  try {
    const result = await execFileAsync(
      oxlintBinPath,
      [...configArgs, "--format", "json", ...targetPaths],
      {
        cwd,
        maxBuffer: 10 * 1024 * 1024,
      },
    );
    stdout = result.stdout;
  } catch (error) {
    const execError = error as { stdout?: string; stderr?: string; message?: string };
    if (typeof execError.stdout === "string" && execError.stdout.trim().startsWith("{")) {
      stdout = execError.stdout;
    } else {
      throw new Error(
        `oxlint CLI execution failed unexpectedly: ${execError.stderr || execError.message || String(error)}`,
      );
    }
  }

  const parsed = JSON.parse(stdout) as OxlintJsonReport;
  const byFile = new Map<string, OxlintDiagnostic[]>();

  for (const diagnostic of parsed.diagnostics ?? []) {
    if (diagnostic.severity !== "error" || !diagnostic.filename) {
      continue;
    }
    const absoluteFile = path.resolve(cwd, diagnostic.filename);
    const key = path.relative(webappDir, absoluteFile).replaceAll("\\", "/");
    const existing = byFile.get(key) ?? [];
    existing.push(diagnostic);
    byFile.set(key, existing);
  }

  return byFile;
}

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
});

describe("実 Oxlint CLI による Vitest・テスト規約ルールのスモーク検証 (webapp/.oxlintrc.json)", () => {
  /** 一時ファイル衝突を避けるためのテスト実行単位の一意トークン */
  const runId = randomUUID().slice(0, 8);

  /** 意図的な違反コードとしてエラー検出を期待する代表フィクスチャ群 */
  const violationFixtures: readonly SmokeFixture[] = [
    {
      label: "Vitest テストでの .only 残存 (vitest/no-focused-tests)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-focused.test.ts`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("フォーカス検証", () => {',
        '  it.only("フォーカスされたテスト", () => { expect(1).toBe(1); });',
        "});",
      ].join("\n"),
      expectedErrorCodes: ["vitest(no-focused-tests)"],
    },
    {
      label: "Vitest テストでの .skip 残存 (vitest/no-disabled-tests)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-disabled.test.ts`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("スキップ検証", () => {',
        '  it.skip("スキップされたテスト", () => { expect(1).toBe(1); });',
        "});",
      ].join("\n"),
      expectedErrorCodes: ["vitest(no-disabled-tests)"],
    },
    {
      label: "Vitest テストでの条件付き expect (vitest/no-conditional-expect)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-conditional.test.ts`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("条件付きアサート検証", () => {',
        '  it("分岐内に expect を置くケース", () => {',
        "    const enabled = Math.random() > 0.5;",
        "    if (enabled) { expect(enabled).toBe(true); }",
        "  });",
        "});",
      ].join("\n"),
      expectedErrorCodes: ["vitest(no-conditional-expect)"],
    },
    {
      label: "Vitest テストでの for ループ内 it 定義 (vitest/prefer-each)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-prefer-each.test.ts`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("ループ内テスト検証", () => {',
        "  for (const value of [1, 2]) {",
        '    it("ループで定義されたテスト", () => { expect(value).toBeGreaterThan(0); });',
        "  }",
        "});",
      ].join("\n"),
      expectedErrorCodes: ["vitest(prefer-each)"],
    },
    {
      label: "Vitest テストでの重複タイトル (vitest/no-identical-title)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-identical.test.ts`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("重複タイトル検証", () => {',
        '  it("同一タイトルのケース", () => { expect(1).toBe(1); });',
        '  it("同一タイトルのケース", () => { expect(2).toBe(2); });',
        "});",
      ].join("\n"),
      expectedErrorCodes: ["vitest(no-identical-title)"],
    },
    {
      label: "Vitest テストでのアサーション欠落 (vitest/expect-expect)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-expect-expect.test.ts`,
      content: [
        'import { describe, it } from "vitest";',
        'describe("アサーション欠落検証", () => {',
        '  it("expect を呼ばないテスト", () => { void 1; });',
        "});",
      ].join("\n"),
      expectedErrorCodes: ["vitest(expect-expect)"],
    },
    {
      label: "Vitest テストでの空タイトル (vitest/valid-title)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-empty-title.test.ts`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("空タイトル検証", () => {',
        '  it("", () => { expect(1).toBe(1); });',
        "});",
      ].join("\n"),
      expectedErrorCodes: ["vitest(valid-title)"],
    },
    {
      label: "Vitest テストでの英語のみタイトル (testing/require-japanese-test-title)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-english.test.ts`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("English suite", () => {',
        '  it("returns ok", () => { expect(1).toBe(1); });',
        "});",
      ].join("\n"),
      expectedErrorCodes: ["testing(require-japanese-test-title)"],
    },
    {
      label: "Vitest テストでの一時採番タイトル (testing/no-temp-test-id)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-temp-id.test.ts`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("UT-1: 採番付きスイート", () => {',
        '  it("TC-01: 採番付きテスト", () => { expect(1).toBe(1); });',
        "});",
      ].join("\n"),
      expectedErrorCodes: ["testing(no-temp-test-id)"],
    },
    {
      label:
        "Vitest テストでの node:fs/promises および fs/promises モック (testing/no-fs-promises-mock)",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-fs-mock.test.ts`,
      content: [
        'import { describe, expect, it, vi } from "vitest";',
        'vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));',
        'vi.doMock("fs/promises", () => ({ writeFile: vi.fn() }));',
        'describe("ファイルシステムモック検証", () => {',
        '  it("ダミー検証", () => { expect(1).toBe(1); });',
        "});",
      ].join("\n"),
      expectedErrorCodes: ["testing(no-fs-promises-mock)"],
    },
    {
      label: "Medium ブラウザテスト (*.browser.test.tsx) での Vitest・表記・FS モック違反",
      relativePath: `src/components/atoms/__oxlint-testing-smoke-${runId}-medium.browser.test.tsx`,
      content: [
        'import { describe, expect, it, vi } from "vitest";',
        'vi.mock("node:fs/promises", () => ({}));',
        'describe("Medium english suite", () => {',
        '  it.only("IT-1: ブラウザテスト", () => { expect(1).toBe(1); });',
        "});",
      ].join("\n"),
      expectedErrorCodes: [
        "vitest(no-focused-tests)",
        "testing(require-japanese-test-title)",
        "testing(no-temp-test-id)",
        "testing(no-fs-promises-mock)",
      ],
    },
    {
      label: "Playwright E2E spec での英語のみタイトル (testing/require-japanese-test-title)",
      relativePath: `e2e/__oxlint-testing-smoke-${runId}-english.spec.ts`,
      content: [
        'import { expect, test } from "./fixtures/test";',
        'test.describe("Top page English suite", () => {',
        '  test("renders login button", async ({ topLoginPage }) => {',
        "    await topLoginPage.goto();",
        "    await expect(topLoginPage.ssoLoginButton).toBeVisible();",
        "  });",
        "});",
      ].join("\n"),
      expectedErrorCodes: ["testing(require-japanese-test-title)"],
    },
    {
      label: "Playwright E2E spec での一時採番タイトル (testing/no-temp-test-id)",
      relativePath: `e2e/__oxlint-testing-smoke-${runId}-temp-id.spec.ts`,
      content: [
        'import { expect, test } from "./fixtures/test";',
        'test.describe("E2E-1: TOPページ", () => {',
        '  test("E2E-02: ログインボタンが表示されること", async ({ topLoginPage }) => {',
        "    await topLoginPage.goto();",
        "    await expect(topLoginPage.ssoLoginButton).toBeVisible();",
        "  });",
        "});",
      ].join("\n"),
      expectedErrorCodes: ["testing(no-temp-test-id)"],
    },
  ];

  /** 規約に準拠しておりエラー 0 件で通過することを期待する代表フィクスチャ群 */
  const allowedFixtures: readonly SmokeFixture[] = [
    {
      label: "規約準拠の Small Vitest テスト（日本語タイトル・it.each・実 FS・境界モック）",
      relativePath: `src/lib/format/__oxlint-testing-smoke-${runId}-valid.test.ts`,
      content: [
        'import { mkdtemp } from "node:fs/promises";',
        'import { describe, expect, it, vi } from "vitest";',
        'vi.mock("@/lib/auth-client", () => ({ authClient: {} }));',
        'describe("規約準拠の単体テスト", () => {',
        '  it.each([{ label: "正の数値", input: 1, expected: 1 }])("$label をそのまま返すこと", ({ input, expected }) => {',
        "    expect(typeof mkdtemp).toBe('function');",
        "    expect(input).toBe(expected);",
        "  });",
        "});",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "規約準拠の Medium ブラウザテスト (*.browser.test.tsx)",
      relativePath: `src/components/atoms/__oxlint-testing-smoke-${runId}-valid.browser.test.tsx`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("規約準拠のブラウザテスト", () => {',
        '  it("ボタンが描画されること", () => {',
        "    expect(true).toBe(true);",
        "  });",
        "});",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "規約準拠の Playwright E2E spec (カスタム Fixture・POM・日本語タイトル)",
      relativePath: `e2e/__oxlint-testing-smoke-${runId}-valid.spec.ts`,
      content: [
        'import { expect, test } from "./fixtures/test";',
        'test.describe("TOPページ（未ログイン時）", () => {',
        '  test("ログインボタンが表示されること", async ({ topLoginPage }) => {',
        "    await topLoginPage.goto();",
        "    await expect(topLoginPage.ssoLoginButton).toBeVisible();",
        "  });",
        "});",
      ].join("\n"),
      expectedErrorCodes: [],
    },
  ];

  const allFixtures = [...violationFixtures, ...allowedFixtures];
  let diagnosticsFromWebapp = new Map<string, OxlintDiagnostic[]>();
  let diagnosticsFromRepoRoot = new Map<string, OxlintDiagnostic[]>();

  beforeAll(async () => {
    const createdPaths: string[] = [];

    try {
      for (const fixture of allFixtures) {
        const absolutePath = path.join(webappDir, fixture.relativePath);
        await mkdir(path.dirname(absolutePath), { recursive: true });
        createdPaths.push(absolutePath);
        await writeFile(absolutePath, fixture.content, "utf8");
      }

      const targetRelativePaths = allFixtures.map((fixture) => fixture.relativePath);
      const repoRootTargetArgs = targetRelativePaths.map((relPath) => `webapp/${relPath}`);

      diagnosticsFromWebapp = await runOxlintCli(webappDir, [], targetRelativePaths);
      diagnosticsFromRepoRoot = await runOxlintCli(
        repoRootDir,
        ["-c", "webapp/.oxlintrc.json"],
        repoRootTargetArgs,
      );
    } finally {
      await Promise.allSettled(createdPaths.map((filePath) => rm(filePath, { force: true })));
    }
  }, 30_000);

  it.each(violationFixtures)(
    "違反コード「$label」を webapp/ 実行とリポジトリルート実行の双方でエラー検出すること",
    ({ relativePath, expectedErrorCodes }) => {
      const webappCodes = (diagnosticsFromWebapp.get(relativePath) ?? []).map((d) => d.code);
      const repoRootCodes = (diagnosticsFromRepoRoot.get(relativePath) ?? []).map((d) => d.code);

      for (const expectedCode of expectedErrorCodes) {
        expect(webappCodes).toContain(expectedCode);
        expect(repoRootCodes).toContain(expectedCode);
      }
    },
  );

  it.each(allowedFixtures)(
    "許容コード「$label」が webapp/ 実行とリポジトリルート実行の双方でエラー 0 件で通過すること",
    ({ relativePath }) => {
      expect(diagnosticsFromWebapp.get(relativePath) ?? []).toEqual([]);
      expect(diagnosticsFromRepoRoot.get(relativePath) ?? []).toEqual([]);
    },
  );
});
