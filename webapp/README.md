# Webapp

`instagram-feed-epublisher` の Web アプリケーション本体です。
Next.js (App Router) + TypeScript + Better Auth を採用しています。

> [!NOTE]
> リポジトリ全体の概要、前提環境、Meta for Developers のセットアップ手順、環境変数の設定方法は、**[プロジェクトルートの README.md](../README.md)** を参照してください。

---

## 開発コマンド一覧

すべてのコマンドは `webapp/` ディレクトリ内で実行します（プロジェクトルートからも `pnpm <コマンド>` で直接実行可能です）。

| コマンド             | 説明                                                                                                                                                                   |
| :------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`           | 開発サーバー起動（ローカル HTTPS: `https://localhost:3000`）                                                                                                           |
| `pnpm clean`         | Next.js ビルドキャッシュ（`.next` / `.next-e2e`）の削除                                                                                                                |
| `pnpm build`         | Next.js 本番用ビルド                                                                                                                                                   |
| `pnpm build:clean`   | ビルドキャッシュ削除後のクリーンビルド                                                                                                                                 |
| `pnpm start`         | ビルド済みアプリケーションの起動                                                                                                                                       |
| `pnpm lint`          | Oxlint による静的解析（`eslint-plugin-boundaries` v7 境界検証・`import/no-nodejs-modules`・AST/Playwright カスタムプラグイン含む。ルートでは `pnpm lint:code` に対応） |
| `pnpm typecheck`     | `next typegen && tsc --noEmit` による型チェック                                                                                                                        |
| `pnpm format`        | oxfmt によるコードフォーマット                                                                                                                                         |
| `pnpm format:check`  | oxfmt によるフォーマットチェック                                                                                                                                       |
| `pnpm test`          | 全テスト実行（Small → Medium → Large）                                                                                                                                 |
| `pnpm test:small`    | Small テスト（Node / Vitest 単体・API・OpenAPI 契約テスト）                                                                                                            |
| `pnpm test:medium`   | Medium テスト（Vitest Browser Mode 実ブラウザ結合テスト）                                                                                                              |
| `pnpm test:large`    | Large テスト（Playwright フルスタック E2E テスト）                                                                                                                     |
| `pnpm doc:apischema` | Zod v4 スキーマから `docs/openapi/` へ OpenAPI JSON / Redocly 静的 HTML 生成                                                                                           |
| `pnpm lint:openapi`  | Redocly CLI (`redocly lint`) による全 OpenAPI 3.1 仕様書の妥当性検証                                                                                                   |
| `pnpm e2etest`       | Playwright によるフルスタック E2E テスト実行（`pnpm test:large` 相当）                                                                                                 |
| `pnpm e2etest:ui`    | Playwright UI モードでのテスト実行                                                                                                                                     |
| `pnpm e2etest:debug` | Playwright デバッグモードでのテスト実行                                                                                                                                |

---

## ディレクトリ構成

```text
webapp/
├── app/                  # Next.js App Router
│   ├── api/              # API エンドポイント（リクエスト受付・検証とレスポンス返却がメインで詳細な処理は src/lib）
│   │   ├── auth/         # 認証エンドポイント
│   │   ├── epub/         # EPUB 生成 API (`/api/epub`, `/api/epub/demo`)
│   │   ├── instagram/    # Instagram フィード・ハッシュタグ候補 API
│   │   └── user/         # 退会・セッション破棄 API (`/api/user/delete`)
│   ├── data-deletion/    # Meta 審査向けデータ削除手順ページ
│   ├── layout.tsx        # ルートレイアウト
│   ├── privacy/          # Meta 審査向けプライバシーポリシーページ
│   ├── page.tsx          # メイン UI 画面
│   └── terms/            # Meta 審査向け利用規約ページ
├── certs/                # ローカル HTTPS 用証明書 (mkcert)
├── e2e/                  # Playwright E2E テスト (POM + Custom Fixtures)
│   ├── fixtures/         # Page Object・API モック注入用 Custom Fixtures
│   └── pages/            # Page Object Model クラス群
├── scripts/              # 開発サーバー・OpenAPI モック/仕様書生成・Oxlint プラグイン
└── src/
    ├── __fixtures__/     # テスト用共通フィクスチャ（EPUB ZIP 検証ヘルパー・サンプル画像）
    ├── components/       # ドメイン非依存の共通 UI コンポーネント (Atomic Design)
    │   ├── atoms/        # 最小単位の汎用 UI 要素（例: ActionButton, FormInput, FieldErrorMessage 等）
    │   ├── molecules/    # 単一責務の複合 UI パーツ（例: AlertBanner, ModalDialog, SegmentedControl 等）
    │   └── organisms/    # ページ横断のレイアウトブロック（例: Navbar, SiteFooter, LegalPage 等）
    ├── features/         # 機能ドメイン垂直スライス (Feature-First: model/・ui/・index.ts)
    │   ├── auth/         # 認証・デモ遷移・ログアウト通知・退会モーダル
    │   ├── feed-filter/  # Step 1: フィード絞り込み・ハッシュタグ候補・期間プリセット
    │   ├── feed/         # Step 2: 投稿確認・カルーセル個別選択・並び替え・各ページタイトル一括設定
    │   └── epub-export/  # Step 3: EPUB 装丁設定・表紙テーマ・生成実行・書き出しモーダル
    ├── lib/              # 共通ライブラリ・ビジネスロジック（各ドメインに共用 `index.ts` とサーバー専用 `index.server.ts`（`import "server-only"`）を定義）
    │   ├── auth/         # Better Auth 設定（`better-auth.ts`）・セッション解決・退会処理・スキーマ（`index.ts` / `index.server.ts`）
    │   ├── client/       # フロントエンド向け API クライアント（`instagram.ts`, `epub.ts`, `user.ts`）・ブラウザ向けロガー（`logger.ts` / LogTape `getConsoleSink`）
    │   ├── demo/         # デモ体験モード用サンプルデータ正本（`index.ts`）
    │   ├── epub/         # EPUB 生成サービス（DI）・Composition Root（`composition.ts`）・スキーマ・章タイトル・表紙テーマ（`index.ts` / `index.server.ts`）
    │   │   └── internal/ # 低レベル EPUB 組版・材料準備・画像保存・表紙／章 TSX レンダリング（`epub-builder`, `chapter-preparer`, `cover-renderer`, `template-renderer` 等）
    │   ├── format/       # 日時・タイムゾーン変換およびタイムスタンプソート（`date.ts`, `sort.ts`, `index.ts`）
    │   ├── http/         # API 共通エラー定義・スキーマ（`index.ts`）・HTTP エラーレスポンス変換（`index.server.ts`）
    │   ├── instagram/    # フィード取得・ハッシュタグ集計サービス・フィルタ・スキーマ・メディア解決（`index.ts` / `index.server.ts`）
    │   │   └── internal/ # Meta Graph API 共通通信基盤・ページネーション取得・CDN 並列取得（`meta-api-client`, `graph-client`, `media-fetcher`）
    │   ├── internal/     # ドメイン横断の低レベル内部基盤（`concurrency.ts`）
    │   ├── auth-client.ts # Better Auth クライアント
    │   ├── env.ts        # 環境変数の検証・読み込み
    │   ├── legal.ts      # 法的ページ共通定数
    │   └── logger.ts     # サーバー専用構造化ロガー（`import "server-only"` / LogTape + Winston / 本番 Cloud Logging 1 行 JSON / テスト・E2E 抑止対応）
    └── types/            # UI・ドメイン共通型定義 (ui.ts 等)
```

---

## E2E テスト（Playwright）について

- テスト実行（ヘッドレス）: `pnpm e2etest`
- ブラウザ目視実行（実ウィンドウ表示・1ワーカー・500ms スロー再生）: `pnpm e2etest:headed`
- インタラクティブ UI モード: `pnpm e2etest:ui`
- レポート出力付き実行（サーバーを常駐させず `webapp/playwright-report/` 配下に `index.html`・`summary.md`・`results.json`・動画・スクリーンショットを静的出力して終了）: `pnpm e2etest:report`
- デフォルトの E2E `baseURL`: `http://localhost:3100`（ローカル開発用の `https://localhost:3000` とポート競合しない独立プロセスで自動起動）
- ビルド出力先（`distDir`）の分離とログ抑止: E2E 用 `next dev` は `NEXT_DIST_DIR=".next-e2e"`・`LOG_LEVEL="silent"`・`NEXT_PUBLIC_LOG_LEVEL="silent"` で起動するため、`pnpm dev`（`.next`）を起動したままでも `.next/dev` ロック競合や `stale` キャッシュ汚染・異常系テスト時の警告スタックトレースノイズなしで E2E を実行できます（`pnpm clean` で `.next` / `.next-e2e` の両方を削除可能）。
- 外部通信の安全性: `docs/openapi/instagram-graph-api.openapi.yaml` に準拠したローカルモックサーバー（`127.0.0.1:4010`）が自動起動し、本番 Instagram API へ一切アクセスせずに OAuth ログイン〜BFF API〜UI 操作を一気通貫で検証します。
- コード品質ガード: `webapp/e2e/AGENTS.md` および `scripts/oxlint-plugin-playwright.mjs` により、POM 構造・User-Facing ロケータ・Web-First Assertions が `pnpm lint:code`（およびルート `pnpm lint` / `pnpm verify`）で機械的に強制されます。
- 完了前検証ゲート: リポジトリルートの `pnpm verify` および [`.agent/skills/verification-gate/SKILL.md`](../.agent/skills/verification-gate/SKILL.md) により、変更完了前の全検証と E2E 追加・更新判断を標準化しています。

---

## アーキテクチャ静的検証（Oxlint）について

`webapp/.oxlintrc.json` では、依存境界と AST 規約を以下の役割分担で機械強制しています。

- **Oxlint 組み込みルール（Rust ネイティブ）**:
  - `import/no-cycle`: `app/**`・`src/**` 全体での循環依存を禁止。
  - `import/no-nodejs-modules`: `app/api/**/route.{ts,tsx}`（テスト除く）での Node 標準モジュール直接 import を禁止。
- **`eslint-plugin-boundaries` v7（Oxlint `jsPlugins` 経由・`eslint-import-resolver-typescript`）**:
  - `boundaries/no-unknown-files`: `app/**`・`src/**` 配下の未分類ファイル・新規ディレクトリを即座にエラー検知。
  - `boundaries/no-unknown-dependencies`（`require: "element"`）＋ `boundaries/dependencies`（`default: "disallow"`、`unresolvableAlias: false`）: レイヤー単方向依存、Feature Public API（`index.ts`）、Cross-feature 禁止、`src/lib/` ドメイン公開境界（`index.ts` / `index.server.ts`）・`internal/` 隔離、`src/lib/client/**` 分離、純粋 `model/` の React 禁止、Atoms のランタイム React 禁止（`import type` のみ許可）をホワイトリスト方式で強制。
  - `webapp/` 起点・リポジトリルート起点のいずれから `oxlint` を実行しても同一の判定となるよう要素パターンおよび TypeScript リゾルバを設定。
- **カスタム AST プラグイン（`scripts/oxlint-plugin-architecture.mjs`）**:
  - 依存グラフだけでは表現できない AST・コメント固有の 4 ルール（`no-wildcard-reexport`, `require-file-header`, `require-jsdoc`, `no-raw-error-json-in-api-route`）のみを保持。
- **実 CLI スモークテスト（`scripts/oxlint-plugin-architecture.test.ts`）**:
  - 上記 4 ルールの `RuleTester` 単体テストに加え、意図的な違反コードに対して実際の `oxlint` CLI を `webapp/` とリポジトリルートの双方から実行し、リゾルバ破損や設定ドリフトによるサイレント素通りを機械検知します。
