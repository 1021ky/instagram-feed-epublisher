# Webapp

`instagram-feed-epublisher` の Web アプリケーション本体です。
Next.js (App Router) + TypeScript + Better Auth を採用しています。

> [!NOTE]
> リポジトリ全体の概要、前提環境、Meta for Developers のセットアップ手順、環境変数の設定方法は、**[プロジェクトルートの README.md](../README.md)** を参照してください。

---

## 開発コマンド一覧

すべてのコマンドは `webapp/` ディレクトリ内で実行します（プロジェクトルートからも `pnpm <コマンド>` で直接実行可能です）。

| コマンド             | 説明                                                                         |
| :------------------- | :--------------------------------------------------------------------------- |
| `pnpm dev`           | 開発サーバー起動（ローカル HTTPS: `https://localhost:3000`）                 |
| `pnpm clean`         | Next.js ビルドキャッシュ（`.next`）の削除                                    |
| `pnpm build`         | Next.js 本番用ビルド                                                         |
| `pnpm build:clean`   | ビルドキャッシュ削除後のクリーンビルド                                       |
| `pnpm start`         | ビルド済みアプリケーションの起動                                             |
| `pnpm lint`          | oxlint による静的解析                                                        |
| `pnpm format`        | oxfmt によるコードフォーマット                                               |
| `pnpm format:check`  | oxfmt によるフォーマットチェック                                             |
| `pnpm test`          | 全テスト実行（Small → Medium → Large）                                       |
| `pnpm test:small`    | Small テスト（Node / Vitest 単体・API・OpenAPI 契約テスト）                  |
| `pnpm test:medium`   | Medium テスト（Vitest Browser Mode 実ブラウザ結合テスト）                    |
| `pnpm test:large`    | Large テスト（Playwright フルスタック E2E テスト）                           |
| `pnpm doc:apischema` | Zod v4 スキーマから `docs/openapi/` へ OpenAPI JSON / Redocly 静的 HTML 生成 |
| `pnpm lint:openapi`  | Redocly CLI (`redocly lint`) による全 OpenAPI 3.1 仕様書の妥当性検証         |
| `pnpm e2etest`       | Playwright によるフルスタック E2E テスト実行（`pnpm test:large` 相当）       |
| `pnpm e2etest:ui`    | Playwright UI モードでのテスト実行                                           |
| `pnpm e2etest:debug` | Playwright デバッグモードでのテスト実行                                      |

---

## ディレクトリ構成

```text
webapp/
├── app/                  # Next.js App Router
│   ├── api/              # API Route Handlers（薄層 HTTP 境界アダプター）
│   │   ├── auth/         # Better Auth 認証エンドポイント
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
    │   ├── atoms/        # 最小単位 UI 要素 (ActionButton, FieldErrorMessage, FilterChip, FormInput, IconButton, InlineLoadingStatus, InstagramBrandIcon, SelectionCheckbox)
    │   ├── molecules/    # 単一責務の複合パーツ (AlertBanner, InAppBrowserAlert, ModalDialog, SegmentedControl, StatusBanner, StepCardHeader)
    │   └── organisms/    # ページ横断のレイアウトブロック (Navbar, StickyActionBar, SiteFooter, LegalPage)
    ├── features/         # 機能ドメイン垂直スライス (Feature-First: model/・ui/・index.ts)
    │   ├── auth/         # 認証・デモ遷移・ログアウト通知・退会モーダル
    │   ├── feed-filter/  # Step 1: フィード絞り込み・ハッシュタグ候補・期間プリセット
    │   ├── feed/         # Step 2: 投稿確認・カルーセル個別選択・並び替え
    │   └── epub-export/  # Step 3: EPUB 装丁設定・表紙テーマ・生成実行・書き出しモーダル
    ├── lib/              # 共通ライブラリ・ロジック
    │   ├── auth/         # Better Auth セッション・退会 Cookie 破棄サービス・Zod スキーマ
    │   ├── client/       # BFF クライアント API ラッパー（共通エラー解析・Zod ランタイム検証）
    │   ├── epub/         # EPUB 材料準備・並列画像取得・ビルダー・Zod v4 スキーマ・生成サービス
    │   ├── http/         # 全 BFF 共通エラークラス・HTTP エラーレスポンス変換・エラー Zod スキーマ
    │   ├── instagram/    # Instagram Graph API クライアント・Zod v4 スキーマ・フィード／ハッシュタグサービス
    │   └── env.ts        # 遅延評価型 Zod v4 環境変数バリデーション
    └── types/            # UI・ドメイン共通型定義 (ui.ts 等)
```

---

## E2E テスト（Playwright）について

- テスト実行（ヘッドレス）: `pnpm e2etest`
- ブラウザ目視実行（実ウィンドウ表示・1ワーカー・500ms スロー再生）: `pnpm e2etest:headed`
- インタラクティブ UI モード: `pnpm e2etest:ui`
- レポート出力付き実行（サーバーを常駐させず `webapp/playwright-report/` 配下に `index.html`・`summary.md`・`results.json`・動画・スクリーンショットを静的出力して終了）: `pnpm e2etest:report`
- デフォルトの E2E `baseURL`: `http://localhost:3100`（ローカル開発用の `https://localhost:3000` とポート競合しない独立プロセスで自動起動）
- 外部通信の安全性: `docs/openapi/instagram-graph-api.openapi.yaml` に準拠したローカルモックサーバー（`127.0.0.1:4010`）が自動起動し、本番 Instagram API へ一切アクセスせずに OAuth ログイン〜BFF API〜UI 操作を一気通貫で検証します。
- コード品質ガード: `webapp/e2e/AGENTS.md` および `scripts/oxlint-plugin-playwright.mjs` により、POM 構造・User-Facing ロケータ・Web-First Assertions が `pnpm lint` で機械的に強制されます。
