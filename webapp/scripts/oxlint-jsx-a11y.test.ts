/**
 * @file `webapp/.oxlintrc.json` の `jsx-a11y` 静的検査ルールおよび例外設定（テストファイル・Satori 表紙レンダラー）の実 CLI スモークテスト。
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";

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

/** Oxlint `--print-config` 出力内の override 定義 */
interface OxlintPrintedOverride {
  files?: string[];
  excludeFiles?: string[];
  plugins?: string[] | null;
  rules?: Record<string, unknown>;
}

/** Oxlint `--print-config` のルート出力構造 */
interface OxlintPrintedConfig {
  plugins?: string[];
  overrides?: OxlintPrintedOverride[];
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
 * `baseDir` 相対の POSIX パスごとのエラー診断一覧を返す。
 */
async function runOxlintCli(
  cwd: string,
  configArgs: string[],
  targetPaths: string[],
  baseDir: string = webappDir,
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
    const key = path.relative(baseDir, absoluteFile).replaceAll("\\", "/");
    const existing = byFile.get(key) ?? [];
    existing.push(diagnostic);
    byFile.set(key, existing);
  }

  return byFile;
}

/**
 * 指定された作業ディレクトリから `oxlint --print-config` を実行し、解決済み設定 JSON を返す。
 */
async function loadPrintedOxlintConfig(
  cwd: string,
  configArgs: string[],
): Promise<OxlintPrintedConfig> {
  const result = await execFileAsync(oxlintBinPath, [...configArgs, "--print-config"], {
    cwd,
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(result.stdout) as OxlintPrintedConfig;
}

describe("実 Oxlint CLI による jsx-a11y ルールのスモーク検証 (webapp/.oxlintrc.json)", () => {
  /** 一時ファイル衝突を避けるためのテスト実行単位の一意トークン */
  const runId = randomUUID().slice(0, 8);

  /** 意図的な違反コードとしてエラー検出を期待する代表フィクスチャ群 */
  const violationFixtures: readonly SmokeFixture[] = [
    {
      label: "Atoms での img alt 属性欠落 (jsx-a11y/alt-text)",
      relativePath: `src/components/atoms/__oxlint-jsx-a11y-smoke-${runId}-alt.tsx`,
      content: [
        "/** @file スモークテスト用の画像コンポーネント。 */",
        "/** alt 属性が欠落した画像を描画する。 */",
        "export function MissingAltAtom() {",
        '  return <img src="/sample.png" />;',
        "}",
      ].join("\n"),
      expectedErrorCodes: ["jsx-a11y(alt-text)"],
    },
    {
      label:
        "Feature UI での ARIA 属性・型・ロール違反 (jsx-a11y/aria-props, aria-proptypes, aria-role)",
      relativePath: `src/features/feed/ui/__oxlint-jsx-a11y-smoke-${runId}-aria.tsx`,
      content: [
        "/** @file スモークテスト用の ARIA 違反コンポーネント。 */",
        "/** 不正な ARIA 属性・値・ロールを描画する。 */",
        "export function InvalidAriaFeature() {",
        "  return (",
        '    <div aria-labeledby="title" aria-hidden="yes" role="invalid-role">',
        "      不正なARIA属性",
        "    </div>",
        "  );",
        "}",
      ].join("\n"),
      expectedErrorCodes: [
        "jsx-a11y(aria-props)",
        "jsx-a11y(aria-proptypes)",
        "jsx-a11y(aria-role)",
      ],
    },
    {
      label:
        "Pages での aria-unsupported-elements / no-aria-hidden-on-focusable / no-autofocus 違反",
      relativePath: `app/__oxlint-jsx-a11y-smoke-${runId}-focus.tsx`,
      content: [
        "/** @file スモークテスト用のフォーカス・ARIA 非対応要素違反コンポーネント。 */",
        "/** フォーカスや非対応要素の違反を描画する。 */",
        "export function FocusViolationPage() {",
        "  return (",
        "    <div>",
        '      <meta aria-hidden="true" />',
        '      <button type="button" aria-hidden="true">押せないボタン</button>',
        '      <input type="text" autoFocus aria-label="検索" />',
        "    </div>",
        "  );",
        "}",
      ].join("\n"),
      expectedErrorCodes: [
        "jsx-a11y(aria-unsupported-elements)",
        "jsx-a11y(no-aria-hidden-on-focusable)",
        "jsx-a11y(no-autofocus)",
      ],
    },
    {
      label:
        "Feature UI でのクリック・キーボード・フォーカス違反 (click-events-have-key-events, no-static-element-interactions, interactive-supports-focus)",
      relativePath: `src/features/feed/ui/__oxlint-jsx-a11y-smoke-${runId}-interactions.tsx`,
      content: [
        "/** @file スモークテスト用の操作イベント違反コンポーネント。 */",
        "/** キーボード操作・フォーカス非対応の操作要素を描画する。 */",
        "export function InteractiveViolationFeature() {",
        "  return (",
        "    <div>",
        "      <div onClick={() => undefined}>クリックのみ</div>",
        '      <div role="button" onClick={() => undefined} onKeyDown={() => undefined}>フォーカス不可ボタン</div>',
        "    </div>",
        "  );",
        "}",
      ].join("\n"),
      expectedErrorCodes: [
        "jsx-a11y(click-events-have-key-events)",
        "jsx-a11y(no-static-element-interactions)",
        "jsx-a11y(interactive-supports-focus)",
      ],
    },
    {
      label: "Feature UI での未紐付け label 違反 (jsx-a11y/label-has-associated-control)",
      relativePath: `src/features/feed/ui/__oxlint-jsx-a11y-smoke-${runId}-label.tsx`,
      content: [
        "/** @file スモークテスト用の未紐付けラベルコンポーネント。 */",
        "/** フォーム部品に紐付かない label を描画する。 */",
        "export function UnassociatedLabelFeature() {",
        "  return <label>未紐付けラベル</label>;",
        "}",
      ].join("\n"),
      expectedErrorCodes: ["jsx-a11y(label-has-associated-control)"],
    },
    {
      label: "EPUB XHTML レンダラー領域での img alt 属性欠落 (src/lib/epub/internal/*.tsx)",
      relativePath: `src/lib/epub/internal/__oxlint-jsx-a11y-smoke-${runId}-epub.tsx`,
      content: [
        "/** @file スモークテスト用の EPUB 章レンダラー。 */",
        "/** alt 属性が欠落した EPUB 本文画像を描画する。 */",
        "export function MissingAltEpubTemplate() {",
        '  return <img src="file:///post.jpg" />;',
        "}",
      ].join("\n"),
      expectedErrorCodes: ["jsx-a11y(alt-text)"],
    },
  ];

  /** 規約準拠または対象外でありエラー 0 件で通過することを期待する代表フィクスチャ群 */
  const allowedFixtures: readonly SmokeFixture[] = [
    {
      label: "規約準拠のアクセシブルな Atom コンポーネント",
      relativePath: `src/components/atoms/__oxlint-jsx-a11y-smoke-${runId}-valid.tsx`,
      content: [
        "/** @file スモークテスト用のアクセシブルなコンポーネント。 */",
        "/** alt・htmlFor/id・ネイティブ button を備えた UI を描画する。 */",
        "export function AccessibleAtom() {",
        "  return (",
        "    <div>",
        '      <img src="/sample.png" alt="投稿サムネイル" />',
        '      <label htmlFor="smoke-search">検索</label>',
        '      <input id="smoke-search" type="text" />',
        '      <button type="button" onClick={() => undefined}>実行</button>',
        "    </div>",
        "  );",
        "}",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "Small テストファイル (*.test.tsx) は jsx-a11y 対象外",
      relativePath: `src/components/atoms/__oxlint-jsx-a11y-smoke-${runId}-ignored.test.tsx`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("jsx-a11y 除外検証", () => {',
        '  it("テスト内の簡易 JSX で jsx-a11y が発火しないこと", () => {',
        '    const element = <img src="/sample.png" />;',
        "    expect(element).toBeDefined();",
        "  });",
        "});",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "Medium ブラウザテスト (*.browser.test.tsx) は jsx-a11y 対象外",
      relativePath: `src/components/atoms/__oxlint-jsx-a11y-smoke-${runId}-ignored.browser.test.tsx`,
      content: [
        'import { describe, expect, it } from "vitest";',
        'describe("jsx-a11y ブラウザテスト除外検証", () => {',
        '  it("ブラウザテスト内の簡易 JSX で jsx-a11y が発火しないこと", () => {',
        "    const element = <div onClick={() => undefined}>クリック</div>;",
        "    expect(element).toBeDefined();",
        "  });",
        "});",
      ].join("\n"),
      expectedErrorCodes: [],
    },
  ];

  const allFixtures = [...violationFixtures, ...allowedFixtures];
  const trackedCoverRendererPath = "src/lib/epub/internal/cover-renderer.tsx";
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

      const targetRelativePaths = [
        ...allFixtures.map((fixture) => fixture.relativePath),
        trackedCoverRendererPath,
      ];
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

  it("実ファイルの Satori 表紙レンダラー (cover-renderer.tsx) が両 CWD でエラー 0 件で通過すること", () => {
    expect(diagnosticsFromWebapp.get(trackedCoverRendererPath) ?? []).toEqual([]);
    expect(diagnosticsFromRepoRoot.get(trackedCoverRendererPath) ?? []).toEqual([]);
  });
});

describe("Satori 表紙レンダラー (cover-renderer.tsx) の jsx-a11y 例外設定検証", () => {
  it("JSONC コメント付き webapp/.oxlintrc.json の jsx-a11y オーバーライドが template-renderer を対象にし cover-renderer.tsx のみ除外すること", async () => {
    const [webappConfig, repoRootConfig] = await Promise.all([
      loadPrintedOxlintConfig(webappDir, []),
      loadPrintedOxlintConfig(repoRootDir, ["-c", "webapp/.oxlintrc.json"]),
    ]);

    const webappOverride = webappConfig.overrides?.find(
      (override) => Array.isArray(override.plugins) && override.plugins.includes("jsx-a11y"),
    );
    const repoRootOverride = repoRootConfig.overrides?.find(
      (override) => Array.isArray(override.plugins) && override.plugins.includes("jsx-a11y"),
    );

    expect(webappOverride).toBeDefined();
    expect(repoRootOverride).toBeDefined();
    expect(webappConfig.plugins?.length).toBeGreaterThan(0);
    expect(webappOverride?.plugins).toEqual(expect.arrayContaining(webappConfig.plugins ?? []));
    expect(repoRootOverride?.plugins).toEqual(expect.arrayContaining(repoRootConfig.plugins ?? []));
    expect(webappOverride?.files).toContain("src/lib/epub/**/*.tsx");
    expect(webappOverride?.excludeFiles).toContain("src/lib/epub/internal/cover-renderer.tsx");
    expect(repoRootOverride?.files).toContain("src/lib/epub/**/*.tsx");
    expect(repoRootOverride?.excludeFiles).toContain("src/lib/epub/internal/cover-renderer.tsx");

    // 抽出された実際の jsx-a11y オーバーライド設定を使い、追跡対象ファイルを変更せずに隔離環境で除外動作を実 CLI 検証する
    const tempWorkspace = await mkdtemp(path.join(os.tmpdir(), "oxlint-jsx-a11y-cover-"));
    try {
      const tempWebappDir = path.join(tempWorkspace, "webapp");
      const tempEpubInternalDir = path.join(tempWebappDir, "src", "lib", "epub", "internal");
      await mkdir(tempEpubInternalDir, { recursive: true });

      await writeFile(
        path.join(tempWebappDir, ".oxlintrc.json"),
        JSON.stringify({ overrides: [webappOverride] }),
        "utf8",
      );

      const decorativeImgSample = [
        "export function DecorativeImage() {",
        '  return <img src="decor.png" />;',
        "}",
      ].join("\n");

      const coverRelPath = "src/lib/epub/internal/cover-renderer.tsx";
      const templateRelPath = "src/lib/epub/internal/template-renderer.tsx";
      await writeFile(path.join(tempWebappDir, coverRelPath), decorativeImgSample, "utf8");
      await writeFile(path.join(tempWebappDir, templateRelPath), decorativeImgSample, "utf8");

      const [isolatedWebappDiags, isolatedRootDiags] = await Promise.all([
        runOxlintCli(tempWebappDir, [], [coverRelPath, templateRelPath], tempWebappDir),
        runOxlintCli(
          tempWorkspace,
          ["-c", "webapp/.oxlintrc.json"],
          [`webapp/${coverRelPath}`, `webapp/${templateRelPath}`],
          tempWebappDir,
        ),
      ]);

      expect(isolatedWebappDiags.get(coverRelPath) ?? []).toEqual([]);
      expect(isolatedRootDiags.get(coverRelPath) ?? []).toEqual([]);
      expect((isolatedWebappDiags.get(templateRelPath) ?? []).map((d) => d.code)).toContain(
        "jsx-a11y(alt-text)",
      );
      expect((isolatedRootDiags.get(templateRelPath) ?? []).map((d) => d.code)).toContain(
        "jsx-a11y(alt-text)",
      );
    } finally {
      await rm(tempWorkspace, { recursive: true, force: true });
    }
  }, 30_000);
});
