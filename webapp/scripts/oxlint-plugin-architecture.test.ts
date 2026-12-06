import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { RuleTester } from "oxlint/plugins-dev";
import { beforeAll, describe, expect, it } from "vitest";
import { rules } from "./oxlint-plugin-architecture.mjs";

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

/** TypeScript / TSX 構文で AST 固有アーキテクチャルールを検証するための Oxlint RuleTester インスタンス */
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
  /** エラーコードを持たない診断（`reportUnusedDisableDirectives` 等）向けの期待メッセージ正規表現一覧 */
  expectedMessagePatterns?: readonly RegExp[];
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

describe("AST 固有アーキテクチャ制約 Oxlint プラグイン (oxlint-plugin-architecture)", () => {
  ruleTester.run(
    "バレルファイルでのワイルドカード再エクスポート禁止ルール (no-wildcard-reexport)",
    rules["no-wildcard-reexport"],
    {
      valid: [
        {
          name: "バレルファイルでの明示的な名前付きエクスポートを許可する",
          filename: "/repo/webapp/src/features/auth/index.ts",
          code: 'export { LoginCard, type LoginCardProps } from "./ui/LoginCard";',
        },
        {
          name: "index.server.ts での明示的な名前付きエクスポートを許可する",
          filename: "/repo/webapp/src/lib/epub/index.server.ts",
          code: 'import "server-only"; export { generateFeedEpub } from "./composition";',
        },
        {
          name: "index.ts / index.server.ts 以外のファイルは対象外とする",
          filename: "/repo/webapp/src/lib/client/instagram.ts",
          code: 'export * from "@/lib/instagram";',
        },
      ],
      invalid: [
        {
          name: "index.ts での export * from を禁止する",
          filename: "/repo/webapp/src/features/auth/index.ts",
          code: 'export * from "./model/profile";',
          errors: [{ message: /Wildcard re-export \(`export \*`\) is forbidden/ }],
        },
        {
          name: "index.server.ts での export * from を禁止する",
          filename: "/repo/webapp/src/lib/instagram/index.server.ts",
          code: 'export * from "./media-feed-service";',
          errors: [{ message: /Wildcard re-export \(`export \*`\) is forbidden/ }],
        },
      ],
    },
  );

  ruleTester.run(
    "実装ファイル先頭の @file ヘッダ必須ルール (require-file-header)",
    rules["require-file-header"],
    {
      valid: [
        {
          name: "先頭 JSDoc に具体的な @file 説明文がある実装ファイルを許可する",
          filename: "/repo/webapp/src/features/feed/model/selection.ts",
          code: "/**\n * @file 投稿一覧の選択判定と状態更新を行う。\n */\nexport const count = 1;",
        },
        {
          name: "テストファイルは @file 必須チェックの対象外とする",
          filename: "/repo/webapp/src/features/feed/model/selection.test.ts",
          code: 'import { describe } from "vitest";',
        },
        {
          name: "型宣言ファイル (.d.ts) は @file 必須チェックの対象外とする",
          filename: "/repo/webapp/src/types/custom.d.ts",
          code: "export type Example = string;",
        },
      ],
      invalid: [
        {
          name: "先頭 JSDoc が無い実装ファイルを禁止する",
          filename: "/repo/webapp/src/features/feed/model/selection.ts",
          code: "export const count = 1;",
          errors: [{ message: /must start with a JSDoc header containing `@file/ }],
        },
        {
          name: "先頭 JSDoc に @file タグが含まれない実装ファイルを禁止する",
          filename: "/repo/webapp/src/components/atoms/FilterChip.tsx",
          code: "/**\n * フィルターチップ\n */\nexport function FilterChip() { return null; }",
          errors: [{ message: /must start with a JSDoc header containing `@file/ }],
        },
        {
          name: "@file タグの後に説明文が空の実装ファイルを禁止する",
          filename: "/repo/webapp/src/lib/format/date.ts",
          code: "/**\n * @file   \n */\nexport function formatDate() { return ''; }",
          errors: [{ message: /must start with a JSDoc header containing `@file/ }],
        },
      ],
    },
  );

  ruleTester.run(
    "公開・非公開シンボルの TSDoc/JSDoc 必須ルール (require-jsdoc)",
    rules["require-jsdoc"],
    {
      valid: [
        {
          name: "公開・非公開の function / interface / type / class に JSDoc があるコードを許可する",
          filename: "/repo/webapp/src/lib/epub/example.ts",
          code: [
            "/** @file サンプル実装ファイル。 */",
            "/** 内部用の設定型。 */",
            "type InternalConfig = { limit: number };",
            "/** 公開用のオプション契約。 */",
            "export interface PublicOptions { name: string }",
            "/** 非公開の内部ヘルパー関数。 */",
            "function normalizeLimit(limit: number): number { return Math.max(1, limit); }",
            "/** 公開エントリ関数。 */",
            "export function executeTask(opts: PublicOptions, cfg: InternalConfig) {",
            "  return `${opts.name}:${normalizeLimit(cfg.limit)}`;",
            "}",
            "/** サービスクラス。 */",
            "class InternalRunner {",
            "  /** 実行メソッド。 */",
            "  run(): void {}",
            "}",
            "export { InternalRunner };",
          ].join("\n"),
        },
        {
          name: "トップレベルのアロー関数定数および export default 関数に JSDoc があるコードを許可する",
          filename: "/repo/webapp/src/components/atoms/SampleView.tsx",
          code: [
            "/** @file サンプルコンポーネント。 */",
            "/** ラベル整形用のモジュールスコープ関数。 */",
            "const formatLabel = (text: string) => text.trim();",
            "/** デフォルトエクスポートのコンポーネント。 */",
            "export default function SampleView() {",
            "  const handleClick = () => formatLabel('ok');",
            "  return <button onClick={handleClick}>OK</button>;",
            "}",
          ].join("\n"),
        },
        {
          name: "テストファイルは JSDoc 必須チェックの対象外とする",
          filename: "/repo/webapp/src/lib/epub/example.test.ts",
          code: "function helperWithoutDoc() { return 1; }\ntype LocalType = string;",
        },
        {
          name: "型宣言ファイル (.d.ts) は JSDoc 必須チェックの対象外とする",
          filename: "/repo/webapp/src/types/global.d.ts",
          code: "export interface CustomGlobal { flag: boolean }",
        },
      ],
      invalid: [
        {
          name: "非公開（非 export）の function に JSDoc が無い場合を禁止する",
          filename: "/repo/webapp/src/lib/epub/helper.ts",
          code: [
            "/** @file ヘルパーモジュール。 */",
            'import path from "node:path";',
            "function resolvePath(name: string) { return path.join('/tmp', name); }",
          ].join("\n"),
          errors: [
            { message: /Function `resolvePath` must have a preceding TSDoc\/JSDoc comment/ },
          ],
        },
        {
          name: "公開（export）の function に JSDoc が無い場合を禁止する",
          filename: "/repo/webapp/src/lib/epub/public-fn.ts",
          code: [
            "/** @file 公開モジュール。 */",
            'import path from "node:path";',
            "export function buildPath(name: string) { return path.join('/tmp', name); }",
          ].join("\n"),
          errors: [{ message: /Function `buildPath` must have a preceding TSDoc\/JSDoc comment/ }],
        },
        {
          name: "非公開の type および公開の interface に JSDoc が無い場合を禁止する",
          filename: "/repo/webapp/src/lib/epub/models.ts",
          code: [
            "/** @file 型定義モジュール。 */",
            'import type { ReactNode } from "react";',
            "type InternalId = string;",
            "export interface CardProps { children: ReactNode }",
          ].join("\n"),
          errors: [
            { message: /Type alias `InternalId` must have a preceding TSDoc\/JSDoc comment/ },
            { message: /Interface `CardProps` must have a preceding TSDoc\/JSDoc comment/ },
          ],
        },
        {
          name: "モジュールトップレベルのアロー関数定数に JSDoc が無い場合を禁止する",
          filename: "/repo/webapp/src/lib/epub/arrow.ts",
          code: [
            "/** @file アロー関数モジュール。 */",
            'import path from "node:path";',
            "const toPosix = (p: string) => p.split(path.sep).join('/');",
            "export const formatName = (name: string) => toPosix(name);",
          ].join("\n"),
          errors: [
            { message: /Function `toPosix` must have a preceding TSDoc\/JSDoc comment/ },
            { message: /Function `formatName` must have a preceding TSDoc\/JSDoc comment/ },
          ],
        },
        {
          name: "import が無く先頭の @file JSDoc の直後に JSDoc 無し関数がある場合を禁止する（@file 流用防止）",
          filename: "/repo/webapp/src/lib/epub/no-import.ts",
          code: "/**\n * @file import を持たないファイル。\n */\nfunction computeSum(a: number, b: number) { return a + b; }",
          errors: [{ message: /Function `computeSum` must have a preceding TSDoc\/JSDoc comment/ }],
        },
        {
          name: "通常のブロックコメント (/* ... */) や行コメント (//) や空の JSDoc (/** */) のみの場合を禁止する",
          filename: "/repo/webapp/src/lib/epub/invalid-comments.ts",
          code: [
            "/** @file コメント種別検証。 */",
            "// 行コメントのみ",
            "function lineCommentOnly() {}",
            "/* 通常のブロックコメントのみ */",
            "function blockCommentOnly() {}",
            "/**   */",
            "function emptyJsDoc() {}",
          ].join("\n"),
          errors: [
            { message: /Function `lineCommentOnly` must have a preceding TSDoc\/JSDoc comment/ },
            { message: /Function `blockCommentOnly` must have a preceding TSDoc\/JSDoc comment/ },
            { message: /Function `emptyJsDoc` must have a preceding TSDoc\/JSDoc comment/ },
          ],
        },
      ],
    },
  );

  ruleTester.run(
    "BFF Route Handler の catch 内生エラー JSON 禁止ルール (no-raw-error-json-in-api-route)",
    rules["no-raw-error-json-in-api-route"],
    {
      valid: [
        {
          name: "catch ブロックで共通 toApiErrorResponse へ委譲することを許可する",
          filename: "/repo/webapp/app/api/instagram/media/route.ts",
          code: 'export async function GET() { try { return NextResponse.json({ items: [] }); } catch (error) { return toApiErrorResponse(error, logger, "failed"); } }',
        },
        {
          name: "try ブロック内の正常 JSON レスポンスを許可する",
          filename: "/repo/webapp/app/api/user/delete/route.ts",
          code: 'export async function POST() { try { return NextResponse.json({ ok: true }); } catch (error) { return toApiErrorResponse(error, logger, "failed"); } }',
        },
        {
          name: "Better Auth 管理下の /api/auth ルートは対象外とする",
          filename: "/repo/webapp/app/api/auth/[...all]/route.ts",
          code: 'export async function GET() { try { return null; } catch { return NextResponse.json({ error: "x" }, { status: 500 }); } }',
        },
        {
          name: "src/lib/http/error-response.ts 自体での NextResponse.json({ error }) は対象外とする",
          filename: "/repo/webapp/src/lib/http/error-response.ts",
          code: 'export function handle() { try { return null; } catch { return NextResponse.json({ error: "x" }, { status: 500 }); } }',
        },
      ],
      invalid: [
        {
          name: "BFF Route Handler の catch 内で NextResponse.json({ error: ... }) を手書きすることを禁止する",
          filename: "/repo/webapp/app/api/instagram/hashtags/route.ts",
          code: 'export async function GET() { try { return NextResponse.json({ hashtags: [] }); } catch (error) { return NextResponse.json({ error: "failed" }, { status: 401 }); } }',
          errors: [{ message: /must not hand-write `NextResponse\.json\(\{ error: \.\.\. \}\)`/ }],
        },
      ],
    },
  );
});

describe("実 Oxlint CLI によるアーキテクチャ境界・組み込みルールのスモーク検証 (webapp/.oxlintrc.json)", () => {
  /** 一時ファイル衝突を避けるためのテスト実行単位の一意トークン */
  const runId = randomUUID().slice(0, 8);
  /** 並行テスト (`bff-document.test.ts` の /api 走査等) に影響しない一時ルート配置ベース */
  const smokeApiBase = `app/api/auth/__oxlint-smoke-${runId}`;
  /** 将来の `src/lib/client/logger.ts` 追加等との整合検証に使う一時クライアントライブラリ */
  const smokeClientLoggerPath = `src/lib/client/__oxlint-smoke-${runId}-logger.ts`;
  const smokeClientLoggerImport = `@/lib/client/__oxlint-smoke-${runId}-logger`;

  /** 意図的な違反コードとしてエラー検出を期待する代表フィクスチャ群 */
  const violationFixtures: readonly SmokeFixture[] = [
    {
      label: "API Route からエイリアス経由で domain internal/ (epub/internal) を直接 import",
      relativePath: `${smokeApiBase}-domain-internal/route.ts`,
      content: [
        "/** @file 一時スモーク検証用ルート。 */",
        'import { buildEpub } from "@/lib/epub/internal/epub-builder";',
        "export const ref = buildEpub;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "API Route から相対パス経由で domain internal/ (epub/internal) を直接 import",
      relativePath: `${smokeApiBase}-rel-internal/route.ts`,
      content: [
        "/** @file 一時スモーク検証用ルート。 */",
        'import { buildEpub } from "../../../../src/lib/epub/internal/epub-builder";',
        "export const ref = buildEpub;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "API Route からドメイン横断内部基盤 (lib/internal/concurrency) を直接 import",
      relativePath: `${smokeApiBase}-shared-internal/route.ts`,
      content: [
        "/** @file 一時スモーク検証用ルート。 */",
        'import { mapWithConcurrency } from "@/lib/internal/concurrency";',
        "export const ref = mapWithConcurrency;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "API Route から index.server.ts 公開境界をバイパスしてドメイン実装を直接 import",
      relativePath: `${smokeApiBase}-bypass-barrel/route.ts`,
      content: [
        "/** @file 一時スモーク検証用ルート。 */",
        'import { generateEpub } from "@/lib/epub/epub-generation-service";',
        "export const ref = generateEpub;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "API Route から Node 標準モジュール (node:fs/promises) を直接 import",
      relativePath: `${smokeApiBase}-node-fs/route.ts`,
      content: [
        "/** @file 一時スモーク検証用ルート。 */",
        'import { mkdtemp } from "node:fs/promises";',
        "export const ref = mkdtemp;",
      ].join("\n"),
      expectedErrorCodes: ["import(no-nodejs-modules)", "boundaries(dependencies)"],
    },
    {
      label: "逆方向レイヤー依存: Atoms から Molecules を import",
      relativePath: `src/components/atoms/__oxlint-smoke-${runId}-atom-to-mol.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Atom。 */",
        'import { ModalDialog } from "@/components/molecules";',
        "export const ref = ModalDialog;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "逆方向レイヤー依存: Atoms からドメイン型 (@/types/ui) を import",
      relativePath: `src/components/atoms/__oxlint-smoke-${runId}-atom-to-types.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Atom。 */",
        'import type { FeedPostItem } from "@/types/ui";',
        "/** 検証用の型エイリアス。 */",
        "export type Ref = FeedPostItem;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "逆方向レイヤー依存: Molecules から Features を import",
      relativePath: `src/components/molecules/__oxlint-smoke-${runId}-mol-to-feat.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Molecule。 */",
        'import { LoginCard } from "@/features/auth";',
        "export const ref = LoginCard;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "逆方向レイヤー依存: Organisms から Features を import",
      relativePath: `src/components/organisms/__oxlint-smoke-${runId}-org-to-feat.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Organism。 */",
        'import { LoginCard } from "@/features/auth";',
        "export const ref = LoginCard;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "逆方向レイヤー依存: src/lib から Components を import",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-lib-to-comp.ts`,
      content: [
        "/** @file 一時スモーク検証用 lib モジュール。 */",
        'import { ActionButton } from "@/components/atoms";',
        "export const ref = ActionButton;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "別ドメインの internal/ への直接 import (auth -> epub/internal)",
      relativePath: `src/lib/auth/__oxlint-smoke-${runId}-cross-domain-internal.ts`,
      content: [
        "/** @file 一時スモーク検証用 auth モジュール。 */",
        'import { buildEpub } from "@/lib/epub/internal/epub-builder";',
        "export const ref = buildEpub;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "許可対象外のドメイン間 internal 同士 import (instagram/internal -> epub/internal)",
      relativePath: `src/lib/instagram/internal/__oxlint-smoke-${runId}-cross-internal.ts`,
      content: [
        "/** @file 一時スモーク検証用 instagram 内部モジュール。 */",
        'import { buildEpub } from "@/lib/epub/internal/epub-builder";',
        "export const ref = buildEpub;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "プロダクションコードから別要素のテストファイル (*.test.ts) の import",
      relativePath: `src/lib/auth/__oxlint-smoke-${runId}-imports-test.ts`,
      content: [
        "/** @file 一時スモーク検証用モジュール。 */",
        'import "../format/date.test";',
        "export const ok = true;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "同一要素内のコロケーションテストファイル (*.test.ts) の import",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-colocated-test.ts`,
      content: [
        "/** @file 一時スモーク検証用モジュール。 */",
        'import "./date.test";',
        "export const ok = true;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "循環依存の検知 (import/no-cycle)",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-cycle-a.ts`,
      content: [
        "/** @file 循環依存スモーク検証 A。 */",
        `import { b } from "./__oxlint-smoke-${runId}-cycle-b";`,
        "export const a = b + 1;",
      ].join("\n"),
      expectedErrorCodes: ["import(no-cycle)"],
    },
    {
      label: "循環依存の対向側ファイル検知 (import/no-cycle)",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-cycle-b.ts`,
      content: [
        "/** @file 循環依存スモーク検証 B。 */",
        `import { a } from "./__oxlint-smoke-${runId}-cycle-a";`,
        "export const b = a + 1;",
      ].join("\n"),
      expectedErrorCodes: ["import(no-cycle)"],
    },
    {
      label: "Cross-feature 依存: エイリアス経由で別 Feature を import",
      relativePath: `src/features/feed/model/__oxlint-smoke-${runId}-cross-alias.ts`,
      content: [
        "/** @file 一時スモーク検証用 Feature モデル。 */",
        'import { useAuthFlow } from "@/features/auth";',
        "export const ref = useAuthFlow;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "Cross-feature 依存: 相対パス経由で別 Feature を import",
      relativePath: `src/features/feed/ui/__oxlint-smoke-${runId}-cross-rel.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Feature UI。 */",
        'import { LoginCard } from "../../auth/ui/LoginCard";',
        "export const ref = LoginCard;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "Feature Public API バイパス: Pages から Feature 内部 ui/ を直接 import",
      relativePath: `app/__oxlint-smoke-${runId}-deep-feature.tsx`,
      content: [
        "/** @file 一時スモーク検証用ページ。 */",
        'import { PostCard } from "@/features/feed/ui/PostCard";',
        "export const ref = PostCard;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "純粋モデル (features/*/model/ 配下) での React ランタイム import",
      relativePath: `src/features/feed/model/__oxlint-smoke-${runId}-pure-react.ts`,
      content: [
        "/** @file 一時スモーク検証用純粋モデル。 */",
        'import { useState } from "react";',
        "export const ref = useState;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "純粋モデル (features/*/model/ 配下) での React 型 import",
      relativePath: `src/features/feed/model/__oxlint-smoke-${runId}-pure-react-type.ts`,
      content: [
        "/** @file 一時スモーク検証用純粋モデル。 */",
        'import type { ReactNode } from "react";',
        "/** 検証用の型エイリアス。 */",
        "export type Ref = ReactNode;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "ネストした純粋モデル (features/*/model/sub/**) での React import",
      relativePath: `src/features/feed/model/__oxlint-smoke-sub-${runId}/nested-pure.ts`,
      content: [
        "/** @file 一時スモーク検証用ネスト純粋モデル。 */",
        'import { useState } from "react";',
        "export const ref = useState;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "非フック名 (user*.ts) の純粋モデルでの React import（use[A-Z]* 誤分類防止）",
      relativePath: `src/features/feed/model/user-oxlint-smoke-${runId}.ts`,
      content: [
        "/** @file 一時スモーク検証用の非フック純粋モデル。 */",
        'import { useState } from "react";',
        "export const ref = useState;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "純粋モデルから同一 Feature 内 ui/ コンポーネントへの逆方向 import",
      relativePath: `src/features/feed/model/__oxlint-smoke-${runId}-pure-to-ui.ts`,
      content: [
        "/** @file 一時スモーク検証用純粋モデル。 */",
        'import { PostCard } from "../ui/PostCard";',
        "export const ref = PostCard;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "Atoms での React ランタイム import (useState)",
      relativePath: `src/components/atoms/__oxlint-smoke-${runId}-atom-runtime-react.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Atom。 */",
        'import { useState } from "react";',
        "export const ref = useState;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "未分類ディレクトリの新規作成 (boundaries/no-unknown-files)",
      relativePath: `src/__oxlint-smoke-unknown-${runId}/orphan.ts`,
      content: [
        "/** @file 一時スモーク検証用の未分類ファイル。 */",
        "export const value = 1;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(no-unknown-files)"],
    },
    {
      label: "解決不能なエイリアス import (unresolvableAlias: false によるサイレント素通り防止)",
      relativePath: `${smokeApiBase}-unresolved/route.ts`,
      content: [
        "/** @file 一時スモーク検証用ルート。 */",
        'import { missing } from "@/lib/nonexistent/ghost";',
        "export const ref = missing;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(no-unknown-dependencies)", "boundaries(dependencies)"],
    },
    {
      label: "src/lib/client からサーバー専用公開口 (index.server.ts) への不正依存",
      relativePath: `src/lib/client/__oxlint-smoke-${runId}-client-to-server.ts`,
      content: [
        "/** @file 一時スモーク検証用クライアントモジュール。 */",
        'import { generateFeedEpub } from "@/lib/epub/index.server";',
        "export const ref = generateFeedEpub;",
      ].join("\n"),
      expectedErrorCodes: ["boundaries(dependencies)"],
    },
    {
      label: "App Router ページ (app/**/page.tsx) での process.env 直接参照 (node/no-process-env)",
      relativePath: `app/__oxlint-smoke-${runId}-process-env/page.tsx`,
      content: [
        "/** @file 一時スモーク検証用ページ。 */",
        "export const value = process.env.FOO;",
      ].join("\n"),
      expectedErrorCodes: ["node(no-process-env)"],
    },
    {
      label: "API Route (app/api/**) での process.env 直接参照 (node/no-process-env)",
      relativePath: `${smokeApiBase}-process-env/route.ts`,
      content: [
        "/** @file 一時スモーク検証用ルート。 */",
        "export const value = process.env.FOO;",
      ].join("\n"),
      expectedErrorCodes: ["node(no-process-env)"],
    },
    {
      label: "src/lib/env.ts 以外の src/ モジュールでの process.env 直接参照 (node/no-process-env)",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-process-env.ts`,
      content: [
        "/** @file 一時スモーク検証用モジュール。 */",
        "export const value = process.env.FOO;",
      ].join("\n"),
      expectedErrorCodes: ["node(no-process-env)"],
    },
    {
      label: "App Router ルート直下 (app/*.tsx) からの fetch 直接呼び出し (no-restricted-globals)",
      relativePath: `app/__oxlint-smoke-${runId}-root-fetch.tsx`,
      content: [
        "/** @file 一時スモーク検証用ルート直下ページ。 */",
        "/** 検証用の直接 fetch 呼び出し。 */",
        'export async function load() { return fetch("/api/instagram/media"); }',
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-globals)"],
    },
    {
      label:
        "App Router ページ (app/**/page.tsx) からの fetch 直接呼び出し (no-restricted-globals)",
      relativePath: `app/__oxlint-smoke-${runId}-direct-fetch/page.tsx`,
      content: [
        "/** @file 一時スモーク検証用ページ。 */",
        "/** 検証用の直接 fetch 呼び出し。 */",
        'export async function load() { return fetch("/api/instagram/media"); }',
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-globals)"],
    },
    {
      label: "Components 層 (src/components/**) からの fetch 直接呼び出し (no-restricted-globals)",
      relativePath: `src/components/organisms/__oxlint-smoke-${runId}-direct-fetch.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Organism。 */",
        "/** 検証用の直接 fetch 呼び出し。 */",
        'export async function load() { return fetch("/api/instagram/media"); }',
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-globals)"],
    },
    {
      label: "Features 層 (src/features/**) からの fetch 直接呼び出し (no-restricted-globals)",
      relativePath: `src/features/feed/ui/__oxlint-smoke-${runId}-direct-fetch.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Feature UI。 */",
        "/** 検証用の直接 fetch 呼び出し。 */",
        'export async function load() { return fetch("/api/instagram/media"); }',
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-globals)"],
    },
    {
      label: "Features フックでの window.fetch 経由呼び出し (no-restricted-globals)",
      relativePath: `src/features/feed/model/useOxlintSmokeWindowFetch${runId}.ts`,
      content: [
        "/** @file 一時スモーク検証用フック。 */",
        "/** 検証用の window.fetch 呼び出し。 */",
        'export async function useOxlintSmokeWindowFetch() { return window.fetch("/api/instagram/media"); }',
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-globals)"],
    },
    {
      label: "Features フックでの globalThis.fetch 経由呼び出し (no-restricted-globals)",
      relativePath: `src/features/feed/model/useOxlintSmokeGlobalFetch${runId}.ts`,
      content: [
        "/** @file 一時スモーク検証用フック。 */",
        "/** 検証用の globalThis.fetch 呼び出し。 */",
        'export async function useOxlintSmokeGlobalFetch() { return globalThis.fetch("/api/instagram/media"); }',
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-globals)"],
    },
    {
      label: "クライアント API ラッパー (src/lib/client/**) での生 response.json() 呼び出し",
      relativePath: `src/lib/client/__oxlint-smoke-${runId}-raw-json.ts`,
      content: [
        "/** @file 一時スモーク検証用クライアントモジュール。 */",
        "/** 検証用の生 response.json 呼び出し。 */",
        "export async function readRawJson(res: Response) { return res.json(); }",
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-properties)"],
    },
    {
      label: "クライアント API ラッパー (src/lib/client/**) での生 response.text() 呼び出し",
      relativePath: `src/lib/client/__oxlint-smoke-${runId}-raw-text.ts`,
      content: [
        "/** @file 一時スモーク検証用クライアントモジュール。 */",
        "/** 検証用の生 response.text 呼び出し。 */",
        "export async function readRawText(res: Response) { return res.text(); }",
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-properties)"],
    },
    {
      label: "クライアント API ラッパー (src/lib/client/**) での生 JSON.parse() 呼び出し",
      relativePath: `src/lib/client/__oxlint-smoke-${runId}-json-parse.ts`,
      content: [
        "/** @file 一時スモーク検証用クライアントモジュール。 */",
        "/** 検証用の生 JSON.parse 呼び出し。 */",
        "export function parseRaw(raw: string): unknown { return JSON.parse(raw); }",
      ].join("\n"),
      expectedErrorCodes: ["eslint(no-restricted-properties)"],
    },
    {
      label: "未使用の oxlint-disable ディレクティブ残存 (reportUnusedDisableDirectives)",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-unused-disable.ts`,
      content: [
        "/** @file 一時スモーク検証用モジュール。 */",
        "// oxlint-disable-next-line eslint/no-console",
        "export const unusedDisableSample = 1;",
      ].join("\n"),
      expectedErrorCodes: [],
      expectedMessagePatterns: [/Unused oxlint-disable directive/],
    },
    {
      label: "React button 要素での type 属性欠落 (react/button-has-type)",
      relativePath: `src/components/atoms/__oxlint-smoke-${runId}-button-type.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Atom。 */",
        "/** type 未指定ボタンの検証用コンポーネント。 */",
        "export function BadButton() { return <button>Click</button>; }",
      ].join("\n"),
      expectedErrorCodes: ["react(button-has-type)"],
    },
    {
      label: "App Router ページでの生 <a href='/'> 遷移 (nextjs/no-html-link-for-pages)",
      relativePath: `app/__oxlint-smoke-${runId}-html-link/page.tsx`,
      content: [
        "/** @file 一時スモーク検証用ページ。 */",
        "/** 生アンカー遷移の検証用ページ。 */",
        'export default function BadLinkPage() { return <a href="/">Home</a>; }',
      ].join("\n"),
      expectedErrorCodes: ["next(no-html-link-for-pages)"],
    },
    {
      label: "JSDoc @param / @template 説明欠落 (jsdoc)",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-jsdoc.ts`,
      content: [
        "/** @file 一時スモーク検証用モジュール。 */",
        "/**",
        " * 汎用変換ヘルパー。",
        " * @template T",
        " * @param value",
        " * @returns 入力値",
        " */",
        "export function identity<T>(value: T): T { return value; }",
      ].join("\n"),
      expectedErrorCodes: [
        "jsdoc(require-template-description)",
        "jsdoc(require-param-description)",
      ],
    },
    {
      label: "テストブロック外の孤立 expect (vitest/no-standalone-expect)",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-standalone.test.ts`,
      content: ['import { expect } from "vitest";', "expect(1).toBe(1);"].join("\n"),
      expectedErrorCodes: ["vitest(no-standalone-expect)"],
    },
  ];

  /** 規約に準拠しておりエラー 0 件で通過することを期待する代表フィクスチャ群 */
  const allowedFixtures: readonly SmokeFixture[] = [
    {
      label: "Atoms での import type { ReactNode } from 'react'",
      relativePath: `src/components/atoms/__oxlint-smoke-${runId}-atom-type-react.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Atom。 */",
        'import type { ReactNode } from "react";',
        "/** 検証用の型エイリアス。 */",
        "export type Ref = ReactNode;",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "Feature の use[A-Z]*.ts カスタムフックでの React と src/lib/client 参照",
      relativePath: `src/features/feed/model/useOxlintSmoke${runId}.ts`,
      content: [
        "/** @file 一時スモーク検証用カスタムフック。 */",
        'import { useState } from "react";',
        `import { emitClientLog } from "${smokeClientLoggerImport}";`,
        "/** 検証用のフック関数。 */",
        "export function useOxlintSmoke() { emitClientLog(); return useState(0); }",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "API Route のテストファイル (*.test.ts) での node:fs/promises と internal/ import",
      relativePath: `${smokeApiBase}-allowed-test/route.test.ts`,
      content: [
        'import { mkdtemp } from "node:fs/promises";',
        'import { buildEpub } from "@/lib/epub/internal/epub-builder";',
        "export const refs = { mkdtemp, buildEpub };",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "src/lib/client 配下の新規クライアントロガー（@logtape/logtape + env.ts 参照）",
      relativePath: smokeClientLoggerPath,
      content: [
        "/** @file 一時スモーク検証用クライアントロガー。 */",
        'import { getLogger } from "@logtape/logtape";',
        'import { getClientEnv } from "@/lib/env";',
        "/** 検証用のクライアントログ関数。 */",
        "export function emitClientLog() { return { getLogger, getClientEnv }; }",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "Feature UI から src/lib/client 配下モジュールへの参照",
      relativePath: `src/features/feed/ui/__oxlint-smoke-${runId}-uses-client-lib.tsx`,
      content: [
        "/** @file 一時スモーク検証用 Feature UI。 */",
        `import { emitClientLog } from "${smokeClientLoggerImport}";`,
        "export const ref = emitClientLog;",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "Pages 層から src/lib/client 配下モジュールへの参照",
      relativePath: `app/__oxlint-smoke-${runId}-page-uses-client-lib.tsx`,
      content: [
        "/** @file 一時スモーク検証用ページ。 */",
        `import { emitClientLog } from "${smokeClientLoggerImport}";`,
        "export const ref = emitClientLog;",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "テストファイル (*.test.ts) での process.env 参照",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-env.test.ts`,
      content: "export const envVal = process.env.NODE_ENV;",
      expectedErrorCodes: [],
    },
    {
      label: "クライアント API ラッパー (src/lib/client/**) での fetch 呼び出し",
      relativePath: `src/lib/client/__oxlint-smoke-${runId}-fetch-client.ts`,
      content: [
        "/** @file 一時スモーク検証用クライアント API ラッパー。 */",
        "/** 検証用の API 呼び出し関数。 */",
        'export async function fetchMedia() { return fetch("/api/instagram/media"); }',
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "API Route (app/api/**) での fetch 呼び出し",
      relativePath: `${smokeApiBase}-fetch/route.ts`,
      content: [
        "/** @file 一時スモーク検証用ルート。 */",
        "/** 検証用のルートハンドラ。 */",
        'export async function GET() { return fetch("https://example.com"); }',
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "サーバー内部ライブラリ (src/lib/**) での fetch 呼び出し",
      relativePath: `src/lib/instagram/internal/__oxlint-smoke-${runId}-fetch.ts`,
      content: [
        "/** @file 一時スモーク検証用内部通信クライアント。 */",
        "/** 検証用の外部通信関数。 */",
        'export async function callUpstream() { return fetch("https://example.com"); }',
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "Feature UI 単体テスト (*.test.tsx) での fetch と process.env 参照",
      relativePath: `src/features/feed/ui/__oxlint-smoke-${runId}-ui.test.tsx`,
      content: [
        'export async function runTest() { return fetch("/api/instagram/media"); }',
        "export const envVal = process.env.NODE_ENV;",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "Components ブラウザテスト (*.browser.test.tsx) での fetch と process.env 参照",
      relativePath: `src/components/organisms/__oxlint-smoke-${runId}-ui.browser.test.tsx`,
      content: [
        'export async function runBrowserTest() { return fetch("/api/instagram/media"); }',
        "export const envVal = process.env.NODE_ENV;",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "クライアント API ラッパー (src/lib/client/**) での response.blob() 呼び出し",
      relativePath: `src/lib/client/__oxlint-smoke-${runId}-blob.ts`,
      content: [
        "/** @file 一時スモーク検証用クライアントモジュール。 */",
        "/** 検証用のバイナリ Blob 取得関数。 */",
        "export async function readBlob(res: Response) { return res.blob(); }",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label:
        "クライアント API テスト (*.test.ts) での response.json() / .text() / JSON.parse() 参照",
      relativePath: `src/lib/client/__oxlint-smoke-${runId}-client.test.ts`,
      content: [
        "export async function checkMock(res: Response) {",
        "  const a = await res.json();",
        "  const b = await res.text();",
        "  return { a, b, c: JSON.parse('{}') as unknown };",
        "}",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label:
        "Playwright フィクスチャ (e2e/fixtures/**) での use コールバック（react/rules-of-hooks 誤検知なし）",
      relativePath: `e2e/fixtures/__oxlint-smoke-${runId}.ts`,
      content: [
        "/** @file 一時スモーク検証用 Playwright フィクスチャ。 */",
        "/** Playwright use コールバックの誤検知防止確認。 */",
        "export async function setupFixture(page: unknown, use: (val: unknown) => Promise<void>) {",
        "  await use(page);",
        "}",
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "EPUB 内部レンダラー (src/lib/epub/internal/**) での <img> 要素描画",
      relativePath: `src/lib/epub/internal/__oxlint-smoke-${runId}-epub-img.tsx`,
      content: [
        "/** @file 一時スモーク検証用 EPUB レンダラー。 */",
        "/** EPUB XHTML 向けの img 描画確認。 */",
        'export function renderEpubImage(src: string) { return <img src={src} alt="EPUB" />; }',
      ].join("\n"),
      expectedErrorCodes: [],
    },
    {
      label: "説明付き @template / @param / @returns を含む JSDoc",
      relativePath: `src/lib/format/__oxlint-smoke-${runId}-jsdoc-ok.ts`,
      content: [
        "/** @file 一時スモーク検証用モジュール。 */",
        "/**",
        " * 汎用変換ヘルパー。",
        " * @template T - 入力値の型",
        " * @param value - 変換対象の値",
        " * @returns そのままの入力値",
        " */",
        "export function identityOk<T>(value: T): T { return value; }",
      ].join("\n"),
      expectedErrorCodes: [],
    },
  ];

  /** 既存リポジトリファイルのうち規約上の例外としてエラー 0 件で通過すべき対象（一時作成・削除対象外） */
  const existingAllowedTargets = [
    {
      label: "環境変数アクセサ正本 (src/lib/env.ts) での process.env 参照",
      relativePath: "src/lib/env.ts",
    },
    {
      label:
        "BFF クライアント共通基盤 (src/lib/client/api-client.ts) での .json()/.text()/JSON.parse() 参照",
      relativePath: "src/lib/client/api-client.ts",
    },
    {
      label: "EPUB クライアントラッパー (src/lib/client/epub.ts) での response.blob() 参照",
      relativePath: "src/lib/client/epub.ts",
    },
    {
      label: "Next.js 設定ファイル (next.config.mjs) での process.env 参照",
      relativePath: "next.config.mjs",
    },
    {
      label: "開発スクリプト (scripts/dev-https.mjs) での process.env 参照",
      relativePath: "scripts/dev-https.mjs",
    },
  ] as const;

  const allFixtures = [...violationFixtures, ...allowedFixtures];
  let diagnosticsFromWebapp = new Map<string, OxlintDiagnostic[]>();
  let diagnosticsFromRepoRoot = new Map<string, OxlintDiagnostic[]>();

  beforeAll(async () => {
    const createdPaths: string[] = [];
    const createdDirs = new Set<string>();

    try {
      for (const fixture of allFixtures) {
        const absolutePath = path.join(webappDir, fixture.relativePath);
        const dirPath = path.dirname(absolutePath);
        const segments = fixture.relativePath.split("/");
        const topTempDir = fixture.relativePath.startsWith("app/api/auth/__oxlint-smoke")
          ? path.join(webappDir, segments.slice(0, 4).join("/"))
          : segments[0] === "app" &&
              segments.length > 2 &&
              segments[1].startsWith("__oxlint-smoke-")
            ? path.join(webappDir, segments.slice(0, 2).join("/"))
            : fixture.relativePath.startsWith("src/__oxlint-smoke-unknown-")
              ? path.join(webappDir, segments.slice(0, 2).join("/"))
              : fixture.relativePath.startsWith(
                    `src/features/feed/model/__oxlint-smoke-sub-${runId}`,
                  )
                ? path.join(webappDir, segments.slice(0, 5).join("/"))
                : null;
        if (topTempDir) {
          createdDirs.add(topTempDir);
        }
        await mkdir(dirPath, { recursive: true });
        createdPaths.push(absolutePath);
        await writeFile(absolutePath, fixture.content, "utf8");
      }

      const targetRelativePaths = [
        ...allFixtures.map((fixture) => fixture.relativePath),
        ...existingAllowedTargets.map((target) => target.relativePath),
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
      await Promise.allSettled(
        [...createdDirs].map((dirPath) => rm(dirPath, { recursive: true, force: true })),
      );
    }
  }, 30_000);

  it.each(violationFixtures)(
    "違反コード「$label」を webapp/ 実行とリポジトリルート実行の双方でエラー検出すること",
    ({ relativePath, expectedErrorCodes, expectedMessagePatterns = [] }) => {
      const webappDiags = diagnosticsFromWebapp.get(relativePath) ?? [];
      const repoRootDiags = diagnosticsFromRepoRoot.get(relativePath) ?? [];
      const webappCodes = webappDiags.map((d) => d.code);
      const repoRootCodes = repoRootDiags.map((d) => d.code);

      expect(webappDiags.length).toBeGreaterThan(0);
      expect(repoRootDiags.length).toBeGreaterThan(0);

      for (const expectedCode of expectedErrorCodes) {
        expect(webappCodes).toContain(expectedCode);
        expect(repoRootCodes).toContain(expectedCode);
      }
      for (const pattern of expectedMessagePatterns) {
        expect(webappDiags.some((d) => pattern.test(d.message ?? ""))).toBe(true);
        expect(repoRootDiags.some((d) => pattern.test(d.message ?? ""))).toBe(true);
      }
    },
  );

  it.each([...allowedFixtures, ...existingAllowedTargets])(
    "許容コード「$label」が webapp/ 実行とリポジトリルート実行の双方でエラー 0 件で通過すること",
    ({ relativePath }) => {
      expect(diagnosticsFromWebapp.get(relativePath) ?? []).toEqual([]);
      expect(diagnosticsFromRepoRoot.get(relativePath) ?? []).toEqual([]);
    },
  );
});
