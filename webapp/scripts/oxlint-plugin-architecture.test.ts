import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import { rules } from "./oxlint-plugin-architecture.mjs";

RuleTester.describe = ((text: string, fn: () => void) => {
  const label =
    text === "valid"
      ? "正常系（許可されるコード）"
      : text === "invalid"
        ? "異常系（違反として検出されるコード）"
        : text;
  return describe(label, fn);
}) as typeof RuleTester.describe;
RuleTester.it = it;

/** TypeScript / TSX 構文でアーキテクチャルールを検証するための Oxlint RuleTester インスタンス */
const ruleTester = new RuleTester({
  languageOptions: {
    sourceType: "module",
    parserOptions: {
      lang: "tsx",
    },
  },
});

describe("アーキテクチャ制約 Oxlint プラグイン (oxlint-plugin-architecture)", () => {
  ruleTester.run(
    "レイヤー逆依存・ドメイン依存禁止ルール (no-reverse-layer-import)",
    rules["no-reverse-layer-import"],
    {
      valid: [
        {
          name: "atoms から lucide-react と React 型のみを import することを許可する",
          filename: "/repo/webapp/src/components/atoms/IconButton.tsx",
          code: 'import type * as React from "react"; import { X } from "lucide-react";',
        },
        {
          name: "molecules から atoms を import することを許可する",
          filename: "/repo/webapp/src/components/molecules/ModalDialog.tsx",
          code: 'import { IconButton } from "@/components/atoms";',
        },
        {
          name: "organisms から atoms・types・lib を import することを許可する",
          filename: "/repo/webapp/src/components/organisms/Navbar.tsx",
          code: 'import { InstagramBrandIcon } from "@/components/atoms"; import type { UserProfile } from "@/types/ui";',
        },
        {
          name: "lib 内から types を import することを許可する",
          filename: "/repo/webapp/src/lib/format/sort.ts",
          code: 'import type { EpubSortOrder } from "@/types/ui";',
        },
        {
          name: "テストファイルはレイヤー逆依存チェックの対象外とする",
          filename: "/repo/webapp/src/components/atoms/IconButton.test.tsx",
          code: 'import { ModalDialog } from "@/components/molecules";',
        },
      ],
      invalid: [
        {
          name: "atoms から molecules を import することを禁止する",
          filename: "/repo/webapp/src/components/atoms/ActionButton.tsx",
          code: 'import { ModalDialog } from "@/components/molecules";',
          errors: [{ message: /`components\/atoms` must not import from `components\/molecules`/ }],
        },
        {
          name: "atoms からドメイン型 (@/types/ui) を import することを禁止する",
          filename: "/repo/webapp/src/components/atoms/ActionButton.tsx",
          code: 'import type { FeedPostItem } from "@/types/ui";',
          errors: [{ message: /`components\/atoms` must not import from `types`/ }],
        },
        {
          name: "molecules から organisms を import することを禁止する",
          filename: "/repo/webapp/src/components/molecules/StatusBanner.tsx",
          code: 'import { Navbar } from "@/components/organisms";',
          errors: [
            { message: /`components\/molecules` must not import from `components\/organisms`/ },
          ],
        },
        {
          name: "molecules から features を import することを禁止する",
          filename: "/repo/webapp/src/components/molecules/StatusBanner.tsx",
          code: 'import { LoginCard } from "@/features/auth";',
          errors: [{ message: /`components\/molecules` must not import from `features`/ }],
        },
        {
          name: "organisms から features を import することを禁止する",
          filename: "/repo/webapp/src/components/organisms/Navbar.tsx",
          code: 'import { LoginCard } from "@/features/auth";',
          errors: [{ message: /`components\/organisms` must not import from `features`/ }],
        },
        {
          name: "src/lib から components を import することを禁止する",
          filename: "/repo/webapp/src/lib/format/sort.ts",
          code: 'import { ActionButton } from "@/components/atoms";',
          errors: [{ message: /`src\/lib` must not import from `components`/ }],
        },
        {
          name: "相対パス経由での逆方向依存も禁止する",
          filename: "/repo/webapp/src/components/molecules/StatusBanner.tsx",
          code: 'import { LoginCard } from "../../features/auth";',
          errors: [{ message: /`components\/molecules` must not import from `features`/ }],
        },
      ],
    },
  );

  ruleTester.run(
    "Feature Public API 強制ルール (enforce-feature-public-api)",
    rules["enforce-feature-public-api"],
    {
      valid: [
        {
          name: "Feature ルートバレル (@/features/<domain>) からの import を許可する",
          filename: "/repo/webapp/app/page.tsx",
          code: 'import { LoginCard, useAuthFlow } from "@/features/auth";',
        },
        {
          name: "同一スライス内の相対パス import を許可する",
          filename: "/repo/webapp/src/features/auth/ui/LogoutNoticeBanner.tsx",
          code: 'import { formatLogoutBannerTitle } from "../model/profile";',
        },
      ],
      invalid: [
        {
          name: "app から Feature 内部 ui ファイルへの深部 import を禁止する",
          filename: "/repo/webapp/app/page.tsx",
          code: 'import { LoginCard } from "@/features/auth/ui/LoginCard";',
          errors: [{ message: /Import from "@\/features\/auth" instead/ }],
        },
        {
          name: "Feature 内部 model ファイルへの深部 re-export も禁止する",
          filename: "/repo/webapp/app/page.tsx",
          code: 'export { selection } from "@/features/feed/model/selection";',
          errors: [{ message: /Import from "@\/features\/feed" instead/ }],
        },
      ],
    },
  );

  ruleTester.run(
    "Feature 間 Cross-import 禁止ルール (no-cross-feature-import)",
    rules["no-cross-feature-import"],
    {
      valid: [
        {
          name: "同一 Feature 内の相対 import を許可する",
          filename: "/repo/webapp/src/features/feed/ui/PostCard.tsx",
          code: 'import { toPostCardViewModel } from "../model/post-presenter";',
        },
        {
          name: "Feature から共通 components・lib を import することを許可する",
          filename: "/repo/webapp/src/features/epub-export/ui/ExportModal.tsx",
          code: 'import { ModalDialog } from "@/components/molecules"; import { requestEpub } from "@/lib/client/epub";',
        },
        {
          name: "app 層から複数の Feature を import することを許可する",
          filename: "/repo/webapp/app/page.tsx",
          code: 'import { useAuthFlow } from "@/features/auth"; import { useFeedFilter } from "@/features/feed-filter";',
        },
      ],
      invalid: [
        {
          name: "エイリアス経由での別 Feature import を禁止する",
          filename: "/repo/webapp/src/features/epub-export/model/useEpubExport.ts",
          code: 'import { useFeedFilter } from "@/features/feed-filter";',
          errors: [
            {
              message:
                /Cross-feature import from `features\/epub-export` to `features\/feed-filter`/,
            },
          ],
        },
        {
          name: "相対パス経由での別 Feature import を禁止する",
          filename: "/repo/webapp/src/features/epub-export/ui/ExportModal.tsx",
          code: 'import { LoginCard } from "../../auth/ui/LoginCard";',
          errors: [
            { message: /Cross-feature import from `features\/epub-export` to `features\/auth`/ },
          ],
        },
      ],
    },
  );

  ruleTester.run(
    "純粋モデル層の React 依存禁止ルール (no-react-in-pure-model)",
    rules["no-react-in-pure-model"],
    {
      valid: [
        {
          name: "純粋 model ファイルが型と純粋ユーティリティのみを import することを許可する",
          filename: "/repo/webapp/src/features/feed/model/selection.ts",
          code: 'import type { FeedPostItem } from "@/types/ui";',
        },
        {
          name: "use*.ts カスタムフックでの React import を許可する",
          filename: "/repo/webapp/src/features/feed/model/useFeedSelection.ts",
          code: 'import { useCallback, useMemo, useState } from "react";',
        },
        {
          name: "テストファイルは純粋モデル React 禁止の対象外とする",
          filename: "/repo/webapp/src/features/feed/model/selection.test.ts",
          code: 'import * as React from "react";',
        },
      ],
      invalid: [
        {
          name: "純粋 model ファイルでの react ランタイム import を禁止する",
          filename: "/repo/webapp/src/features/epub-export/model/export-payload.ts",
          code: 'import { useState } from "react";',
          errors: [
            { message: /Pure model module `export-payload\.ts` must remain React-independent/ },
          ],
        },
        {
          name: "純粋 model ファイルでの react 型 import も禁止する",
          filename: "/repo/webapp/src/features/feed/model/post-presenter.ts",
          code: 'import type * as React from "react";',
          errors: [
            { message: /Pure model module `post-presenter\.ts` must remain React-independent/ },
          ],
        },
      ],
    },
  );

  ruleTester.run(
    "Atoms のランタイム React 依存禁止ルール (no-runtime-react-in-atoms)",
    rules["no-runtime-react-in-atoms"],
    {
      valid: [
        {
          name: "import type による React 型の参照を許可する",
          filename: "/repo/webapp/src/components/atoms/ActionButton.tsx",
          code: 'import type * as React from "react";',
        },
        {
          name: "インライン型指定子の import { type ReactNode } を許可する",
          filename: "/repo/webapp/src/components/atoms/IconButton.tsx",
          code: 'import { type MouseEvent, type ReactNode } from "react";',
        },
        {
          name: "テストファイルでの React import は許可する",
          filename: "/repo/webapp/src/components/atoms/ActionButton.test.tsx",
          code: 'import { renderToStaticMarkup } from "react-dom/server";',
        },
      ],
      invalid: [
        {
          name: "Atoms 内での React Hooks ランタイム import を禁止する",
          filename: "/repo/webapp/src/components/atoms/FilterChip.tsx",
          code: 'import { useState } from "react";',
          errors: [
            { message: /Runtime import from "react" is forbidden inside `components\/atoms\/`/ },
          ],
        },
        {
          name: "Atoms 内での import * as React ランタイム import を禁止する",
          filename: "/repo/webapp/src/components/atoms/IconButton.tsx",
          code: 'import * as React from "react";',
          errors: [
            { message: /Runtime import from "react" is forbidden inside `components\/atoms\/`/ },
          ],
        },
      ],
    },
  );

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
          name: "テストファイルおよび型宣言ファイル (.d.ts) は JSDoc 必須チェックの対象外とする",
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
    "BFF Route Handler の低レベル I/O 直接 import 禁止ルール (no-low-level-io-in-api-route)",
    rules["no-low-level-io-in-api-route"],
    {
      valid: [
        {
          name: "BFF Route Handler がサーバー専用公開口 (index.server) のみを import することを許可する",
          filename: "/repo/webapp/app/api/instagram/media/route.ts",
          code: 'import { NextResponse } from "next/server"; import { toApiErrorResponse } from "@/lib/http/index.server"; import { fetchFilteredInstagramMedia } from "@/lib/instagram/index.server";',
        },
        {
          name: "BFF Route Handler が EPUB サーバー専用公開口 (index.server) を import することを許可する",
          filename: "/repo/webapp/app/api/epub/route.ts",
          code: 'import { generateFeedEpub, parseEpubRequestPayload } from "@/lib/epub/index.server";',
        },
        {
          name: "src/lib 配下のサービス層では node:fs/promises の import を許可する",
          filename: "/repo/webapp/src/lib/epub/epub-generation-service.ts",
          code: 'import { mkdtemp } from "node:fs/promises";',
        },
        {
          name: "Route Handler のテストファイルでは node:fs/promises の import を許可する",
          filename: "/repo/webapp/app/api/epub/route.test.ts",
          code: 'import { readFile } from "node:fs/promises";',
        },
      ],
      invalid: [
        {
          name: "BFF Route Handler から node:fs/promises を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/epub/route.ts",
          code: 'import { mkdtemp } from "node:fs/promises";',
          errors: [{ message: /must not import low-level I\/O module "node:fs\/promises"/ }],
        },
        {
          name: "BFF Route Handler から node:os を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/epub/demo/route.ts",
          code: 'import os from "node:os";',
          errors: [{ message: /must not import low-level I\/O module "node:os"/ }],
        },
        {
          name: "BFF Route Handler から epub/internal/epub-builder を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/epub/route.ts",
          code: 'import { buildEpub } from "@/lib/epub/internal/epub-builder";',
          errors: [
            {
              message:
                /must not import low-level infrastructure module "@\/lib\/epub\/internal\/epub-builder"/,
            },
          ],
        },
        {
          name: "BFF Route Handler から epub/internal/epub-material-preparer を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/epub/route.ts",
          code: 'import { prepareEpubMaterials } from "@/lib/epub/internal/epub-material-preparer";',
          errors: [
            {
              message:
                /must not import low-level infrastructure module "@\/lib\/epub\/internal\/epub-material-preparer"/,
            },
          ],
        },
        {
          name: "BFF Route Handler から epub/internal/chapter-preparer を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/epub/demo/route.ts",
          code: 'import { prepareChapters } from "@/lib/epub/internal/chapter-preparer";',
          errors: [
            {
              message:
                /must not import low-level infrastructure module "@\/lib\/epub\/internal\/chapter-preparer"/,
            },
          ],
        },
        {
          name: "BFF Route Handler から lib/internal/concurrency を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/epub/route.ts",
          code: 'import { mapWithConcurrency } from "@/lib/internal/concurrency";',
          errors: [
            {
              message:
                /must not import low-level infrastructure module "@\/lib\/internal\/concurrency"/,
            },
          ],
        },
        {
          name: "BFF Route Handler から instagram/internal/media-fetcher を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/epub/route.ts",
          code: 'import { fetchMediaBinaries } from "@/lib/instagram/internal/media-fetcher";',
          errors: [
            {
              message:
                /must not import low-level infrastructure module "@\/lib\/instagram\/internal\/media-fetcher"/,
            },
          ],
        },
        {
          name: "BFF Route Handler から instagram/internal/meta-api-client を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/instagram/media/route.ts",
          code: 'import { requestMetaGraphApi } from "@/lib/instagram/internal/meta-api-client";',
          errors: [
            {
              message:
                /must not import low-level infrastructure module "@\/lib\/instagram\/internal\/meta-api-client"/,
            },
          ],
        },
        {
          name: "BFF Route Handler から instagram/internal/graph-client を直接 import することを禁止する",
          filename: "/repo/webapp/app/api/instagram/media/route.ts",
          code: 'import { fetchGraphMedia } from "@/lib/instagram/internal/graph-client";',
          errors: [
            {
              message:
                /must not import low-level infrastructure module "@\/lib\/instagram\/internal\/graph-client"/,
            },
          ],
        },
        {
          name: "BFF Route Handler から相対パスで internal/ 配下を import することも禁止する",
          filename: "/repo/webapp/app/api/epub/route.ts",
          code: 'import { buildEpub } from "../../../src/lib/epub/internal/epub-builder";',
          errors: [
            {
              message:
                /must not import low-level infrastructure module "\.\.\/\.\.\/\.\.\/src\/lib\/epub\/internal\/epub-builder"/,
            },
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
