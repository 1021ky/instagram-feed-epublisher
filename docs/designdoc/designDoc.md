# Webapp設計ドキュメント

## 1. 目的

- Instagram の投稿を取得し、EPUB としてまとめてダウンロードできる Web UI を提供する。
- 認証は Instagram Login（Instagram API with Instagram Login）を使用し、同一オリジンで API と UI を運用する。

## 2. プロダクトのポリシー

本アプリは以下の製品哲学およびポリシーで設計・実装している。詳細な UI/UX 設計方針やレイアウト規約は [UI/UX 設計ガイドライン](ui-ux-guidelines.md) を参照。

1. **作品・記録そのものの価値（プラットフォーム数値の非掲載）**:
   本アプリが出力する電子書籍（EPUB）の価値は、**「著者が Instagram に投稿した表現・記録そのもの（写真やキャプション文章）」** にある。
   Instagram のプラットフォーム側で外的に付与された数値情報（いいね数、インプレッション数、フォロワー数など）は、**生成される EPUB 書籍には一切含めない**。
   ※Web UI の一覧表示で投稿選定の参考情報として表示することは許容するが、電子書籍への書き出し対象からは厳密に除外する。

2. **「書籍を作り込むツールを目指さない」ポリシー**:
   カラーコードの自由指定、複雑なレイアウト変更、独自カスタムページの無制限な追加、画像補正などは提供しない。細かい装丁や組版は専門の EPUB 編集ツールに委ねる。

3. **投稿内容の非加工・非改変ポリシー**:
   アプリ内で投稿の写真加工（切り抜きやフィルタ適用）やテキストの直接編集は行わない。修正が必要な場合は元の Instagram 投稿側を編集する前提とし、アプリ内では「本に入れる投稿や写真の選定」に集中させる。

## 3. 要件

### 3.1 機能要件

- Instagram ログイン（OAuth）
- 自分の投稿（メディア）の取得
- フィルタ（ハッシュタグ / 期間 / 件数）
- EPUB 生成とダウンロード
- ログアウト・退会（セッション破棄）

### 3.2 非機能要件

- 同一オリジンで UI / API を提供する
- HTTPS 必須（Meta 側の要件に対応）
- ローカル開発でも HTTPS で検証可能
- 最小限の依存で運用を簡潔に保つ

### 3.3 外部サービス要件

- Instagram Login（Instagram API with Instagram Login）
- Instagram Graph API（ユーザー / メディア取得）

## 4. 機能一覧

### 4.1 Web UI

- ログイン / ログアウト / 退会
- フィルタ入力（直近投稿からのハッシュタグ自動補完 `<datalist>`・クイック選択チップ対応）
- フィード取得
- 投稿確認・選択（キーワード検索・一括選択/解除・並び順切替・各ページタイトルの一括テンプレート設定）
- EPUB 生成（デモ体験モード対応）

### 4.2 API

- `/api/auth/*` 認証フロー（Better Auth）
- `/api/instagram/hashtags` 直近投稿からのハッシュタグ候補集計・取得
- `/api/instagram/media` メディア取得
- `/api/user/delete` セッションおよび認証 Cookie の破棄
- `/api/epub` EPUB 生成（デモ用: `/api/epub/demo`）

### 4.3 出力仕様

- Apple Books / Google Play Books / Amazon KDP の 3 ストア準拠の **EPUB 3 固定レイアウト（ポップアップなし・基準キャンバス `1200×1920` / 縦横比 1.6:1・左綴じ `ltr`・横向き見開き `rendition:spread=landscape`）** で出力（詳細は [ADR-0005](../adr/0005-fixed-layout-epub3-photo-book-architecture.md) 参照）
- EPUB にタイトル / 著者 / 連絡先 / Instagram URL を埋め込み、表紙画像はテーマ選択（`1600×2560`・1.6:1・sRGB JPEG・白/アイボリー背景テーマ時は KDP 推奨の淡灰色枠線付き）または 1 枚絵のカスタム表紙画像（`1:1.6` 厳密・`1400×2240`〜`3200×5120px`・JPEG/PNG/WebP・5MB 以下をブラウザ `<canvas>` で `1600×2560` JPEG 正規化＆サーバー `sharp` 再検証）で生成
- 任意の「まえがき・あとがき・著者紹介」（各書記素 400 文字以内・自動ページ分割・裏表紙なし）に対応し、著者紹介文入力時のみ `/me` の `profile_picture_url`（デモ時は同梱アバター）を取得して巻末に配置
- `Noto Sans JP`（Regular / Bold）の WOFF2 を表紙画像とキャプション幅計測に使い、EPUB には収録テキストから動的サブセット化した TTF を埋め込む。サブセット生成失敗時は全グリフ TTF へ変換し、実行コンテナから原本 TTF を除いてライブテキストと軽量化を両立
- 写真ページとキャプションページを分離（見開きで「左: 写真 / 右: タイトル＋キャプション＋元投稿リンク」、カルーセル投稿は写真 1〜N ページに続いてキャプションページを配置）。長文キャプション（最大 2,200 文字）は安全マージン付きで自動ページ分割し欠損・溢れを防止
- 目次（`toc.xhtml` `properties="nav"`・`toc.ncx`）は見出し `'目次'` を使用して `<manifest>` へ登録（`<spine>` からは除外）。各投稿の先頭写真ページのみ 1 ポスト 1 項目で目次登録し、テンプレート（既定: `Post {N}: {YYYY/MM/DD}`、ユーザータイムゾーン変換対応）で統一出力
- 本文画像は長辺上限 `1600px`（拡大なし）・JPEG 品質 `85`・sRGB で最適化し、投稿タイトルに基づく `alt` 属性を付与
- 生成後にブラウザでダウンロード

## 5. システム設計

### 5.1 全体構成

- Next.js App Router 単体運用
- Better Auth + Instagram Login
- API は Next.js の Route Handler で提供

### 5.2 データフロー

- ログイン → OAuth コールバック → 長期トークン取得
- `/me` でユーザー ID 取得 → `/me/media` で投稿取得
- 取得データをフィルタ → EPUB 生成

### 5.3 モジュール構成

- 認証・セッション管理（公開口: `src/lib/auth/index.ts`, `index.server.ts`）: `src/lib/auth/better-auth.ts`、`src/lib/auth/session-service.ts`、`src/lib/auth/account-deletion-service.ts`
- Instagram 連携・集計（公開口: `src/lib/instagram/index.ts`, `index.server.ts`）: `src/lib/instagram/media-feed-service.ts`、`src/lib/instagram/hashtag-service.ts`、内部通信基盤 `src/lib/instagram/internal/`（`meta-api-client.ts`, `graph-client.ts`, `profile-client.ts`, `media-fetcher.ts`）
- EPUB 生成・組版（公開口: `src/lib/epub/index.ts`, `index.server.ts`）: `src/lib/epub/epub-generation-service.ts`（引数渡し DI）、`src/lib/epub/composition.ts`（通常・デモ別の具象依存配線）、`src/lib/epub/chapter-title.ts`、内部組版基盤 `src/lib/epub/internal/`（`epub-builder.ts`, `epub-material-preparer.ts`, `chapter-preparer.ts`, `page-layout.ts`, `caption-paginator.ts`, `editorial-paginator.ts`, `font-subsetter.ts`, `media-downloader.ts`, `cover-renderer.tsx`, `template-renderer.tsx`, `jsx-renderer.ts`）、レイアウト定義 `book_layout/`（`layout.css`, `templates/{content.opf.ejs,toc.xhtml.ejs,toc.ncx.ejs}`）およびライブラリパッチ `patches/@lesjoursfr__html-to-epub@6.2.3.patch`
- 汎用内部基盤・フォーマット・HTTP 契約: `src/lib/internal/concurrency.ts`、`src/lib/format/`（`date.ts`, `sort.ts`, `index.ts`）、`src/lib/http/`（`index.ts`, `index.server.ts`）
- クライアント API ラッパー: `src/lib/client/api-client.ts`、`src/lib/client/instagram.ts`、`src/lib/client/epub.ts`、`src/lib/client/user.ts`
- ロギング基盤: サーバー側 `src/lib/logger.ts`（LogTape + Winston、本番 Cloud Logging 1 行 JSON 出力・`LOG_LEVEL=silent` 抑止）、クライアント側 `src/lib/client/logger.ts`（LogTape + `getConsoleSink`、ブラウザ安全・本番既定 `warn`・`NEXT_PUBLIC_LOG_LEVEL` 制御）
- UI: `app/page.tsx`、`src/features/feed/`、`src/features/feed-filter/`、`src/features/epub-export/`、`src/features/auth/`

## 6. 認証・OAuth 仕様上の制約

- **コールバック URI とログインフロー**: Better Auth の標準 social provider フロー（`signIn.social`）を使用し、コールバックは `/api/auth/callback/instagram` を使用する。Meta アプリ設定のリダイレクト URI にも同じ URL を登録する。
- **PKCE**: PKCE（`S256`）を有効にし、カスタムトークン交換で Better Auth から渡される `code_verifier` を Instagram トークン交換エンドポイントへ転送する。
- **ローカル HTTPS**: Meta の HTTPS 必須要件に合わせ、`mkcert` 証明書と `scripts/dev-https.mjs` を用いてローカル HTTPS 開発を行う。
- **疑似メールアドレス付与**: Instagram Login は `email` を返さないため、`getUserInfo` で `id` / `name` とあわせて疑似メール（`<username>@instagram.local`）を生成して Better Auth の必須項目を満たす。
- **コールバック URL の遷移指定**: OAuth の `callbackURL` にフラグメント（`/#filters` 等）は無効なため、`/?scroll=filters` のようにクエリパラメータで遷移先を指定する。

## 7. 運用・テスト

### 7.1 起動

- ローカル開発（HTTPS）: `pnpm dev`

### 7.2 環境変数

- `BETTER_AUTH_URL`（HTTPS を指定）
- `BETTER_AUTH_SECRET`
- `INSTAGRAM_CLIENT_ID` / `INSTAGRAM_CLIENT_SECRET`
- `LOG_LEVEL`（任意・サーバー側ログレベル、`silent` 指定で E2E 等の出力を抑止） / `NEXT_PUBLIC_LOG_LEVEL`（任意・ブラウザ側ログレベル、本番既定 `warn`）
- `NEXT_PUBLIC_CONTACT_FORM_URL`（任意・未設定時は GitHub Issues へフォールバック）

### 7.3 テスト

- 完了前検証一括実行: `pnpm verify`
- 単体・結合・ブラウザ・E2E テスト: `pnpm test`（内訳: `test:small` / `test:medium` / `test:large`）
- E2E テスト単体（OpenAPI モックサーバー連携）: `pnpm e2etest`

### 7.4 トラブルシュート

- OAuth エラー時はリダイレクト URI・アプリ ID の一致を最優先で確認する
- `user_info_is_missing` は `getUserInfo` の実装を確認する
- `email_is_missing` は疑似メール付与処理を確認する

## 8. 本番インフラ構成

- **基盤**: **Google Cloud Run**（単体コンテナ構成、東京リージョン `asia-northeast1`、最小インスタンス 0）
- **ドメイン**: 独自ドメイン `ksanchu.page`（Cloudflare で DNS 管理。Cloudflare 経由で Cloud Run に接続し、SSL/TLS、DDoS 防御、静的アセットの CDN キャッシュを併用）
- **シークレット管理**: **Google Cloud Secret Manager**
- **CI/CD**: GitHub Actions（Workload Identity Federation によるキーレス連携で、`main` マージ時に自動デプロイ）
- **制約**: 同期 HTTP リクエストで EPUB を生成する構成。大量投稿向けの非同期ジョブ化は未実装（Issue #276 で管理）。

## 9. セッション管理構成と制約

- **構成**: **Better Auth ステートレス（DB レス・暗号化 Cookie）構成**
- **保存方式**: サーバー側に DB を持たず、Instagram の長期アクセストークンとユーザーセッションを、サーバー秘密鍵（`BETTER_AUTH_SECRET`）で暗号化した HttpOnly Cookie（`storeAccountCookie: true`）としてブラウザ側のみに保持する。
- **現在の制約**:
  - サーバー側からのセッション即時失効（強制ログアウト）はできない。
  - Cookie 容量の上限（約 4KB）があるため、セッションへ格納するデータを最小限に抑える。
  - ユーザー設定や課金ステータス等の永続 DB 導入は未実装（Issue #277 で管理）。

## 10. 法的ページ・グローバルポリシー構成

- **対応法規制**: 日本法（個人情報保護法・電気通信事業法）、EU/UK（GDPR 第 6 条の法的根拠・権利行使規定）、米国カリフォルニア州（CCPA/CPRA の非販売・非共有・GPC 尊重規定）を網羅する。
- **ステートレス運用との整合**: 投稿データや生成 EPUB をサーバーに恒久保存せず、インメモリ一時処理のみで完結する方針と、ログアウト／Cookie 削除によるセッション終了を明記する。
- **静的プリレンダリング（SSG）**: 法的ページ（`/privacy`, `/privacy/en`, `/terms`, `/data-deletion`）は Server Component として実装し、ビルド時に完全な HTML として生成する。
- **日英 2 言語対応**: 一般 UI ナビゲーションからは日本語版（`/privacy`）へリンクし、英語版（`/privacy/en`）も URL 直接アクセス可能な構成とする。`LegalPage` コンポーネントに多言語プロップスを備える。
- **データ削除手順（`/data-deletion`）**: ① アプリ内ログアウト & Cookie 削除、② Instagram Web 版「アプリとウェブサイト」設定への直接リンク、③ サーバー上に投稿データ・生成物を保持しない運用の 3 段で案内する。
- **お問い合わせ窓口**: 環境変数 `NEXT_PUBLIC_CONTACT_FORM_URL` で専用 Google フォーム URL を注入し、未設定時は GitHub Issues へフォールバックする。
- **表記方針**: 規約上は一般ユーザー向け公式表記とし、書籍フォーマットは将来拡張性を考慮して「電子書籍」と表記する。内部遷移は `next/link` を使用する。
- **リンク切れ検証**: 法的ページ・フッター内の全リンクを DOM 解析（`linkedom`）し、内部ルートの実在と外部 URL 構文を自動テスト（`app/links.test.tsx`）で検証する。

## 11. テスト基盤および OpenAPI モック構成

1. **Oxlint 静的解析 ＋ Agent-SOP による E2E 規約ガード**:
   - `.oxlintrc.json`（Oxlint 組み込みルール・`eslint-plugin-playwright`・日本語テスト表記規約）により、`waitForTimeout` / `test.only` / `test.skip` / 条件付き `expect` 禁止、`.spec.ts` での直接ロケータ・`page.goto` 禁止、Custom Fixture（`e2e/fixtures/test.ts`）インポート強制、POM 内での `expect` 禁止およびユーザー視点ロケータ優先を `pnpm lint` で強制する。
   - AI エージェント向けの作成・セルフレビュー手順は `playwright-e2e-authoring` / `playwright-e2e-self-review` スキルで管理する。
2. **OpenAPI 3.1 契約検証・ローカルモックサーバー・HTTP モック統一**:
   - 外部 Meta OAuth / Graph API（`/oauth/*`, `/access_token`, `/me`, `/me/media`）の契約仕様は `docs/openapi/instagram-graph-api.openapi.yaml`（OpenAPI 3.1.0）に定義し、`yaml` と `ajv`（`ajv/dist/2020` + `ajv-formats`）で読み込み・レスポンス JSON 検証を行う。
   - 内部 BFF API（`/api/instagram/media`, `/api/instagram/hashtags`, `/api/user/delete`, `/api/epub`, `/api/epub/demo`）は Zod v4 スキーマを API 入出力スキーマの定義元として実行時検証を行い、`scripts/openapi/bff-document.ts` で生成した OpenAPI 3.1.0 仕様に対する実 HTTP レスポンス JSON の OpenAPI 仕様準拠チェックを結合テストで `ajv` を用いて行う。
   - E2E 実行時は `playwright.config.ts` が `openapi-backend` 駆動のローカルモックサーバー（`scripts/mock-instagram-server.mjs`）と E2E 専用 Next.js サーバーを自動起動し、OAuth ログインから Route Handler・`graph-client.ts`・`hashtag-service.ts` まで本番 Instagram に触れずに検証する。`/health`・`/mock-avatar.svg` 等のモック固有ルートは YAML に含めず前段ハンドラで分離する。
   - Vitest（Small / Medium）の HTTP モックは `msw`（Node: `test-fakes/msw/server.ts` の `mswServer` / Browser Mode: `test-fakes/msw/browser.ts` の `mswWorker`）を使用する。Small のデフォルトハンドラ（`test-fakes/msw/handlers.ts`）は `createMockInstagramHandler` を再利用し、Browser Mode 用 `mockServiceWorker.js` は `test-fakes/msw/public/` へ隔離して本番コンテナには含めない。
   - テストコードでの `globalThis.fetch` 等の直接モックは Oxlint（`testing/no-global-fetch-mock`）で禁止する。
   - E2E におけるエラー応答（502）やローディング待機などの異常系・境界値シナリオは、Custom Fixture 内の `page.route()` ゲートでテストケース単位に分離して検証する。

## 12. BFF API・Zod v4 契約管理・環境変数検証標準

全 BFF エンドポイントおよび周辺クライアント・環境変数管理では、以下の設計標準を適用している（詳細は `.github/instructions/api-bff.instructions.md` および `.agent/skills/bff-api-architecture/SKILL.md` を参照）。

1. **薄層 Route Handler・公開境界（`index.ts` / `index.server.ts`）・`internal/` 分離・引数渡し DI**:
   - `app/api/**/route.ts`（Better Auth 管理下の `/api/auth/[...all]` を除く）は入力パース・認証・配線済みユースケース呼出・HTTP 応答変換のみを担い、ドメインへの呼び出しは `index.server.ts`（先頭に `import "server-only";` を付与）経由に統一する。
   - 低レベル実装・外部通信クライアント・EPUB 組版内部モジュール・汎用並列制御は `internal/` サブディレクトリ（`src/lib/internal/`, `src/lib/epub/internal/`, `src/lib/instagram/internal/`）へ分離し、クライアント共用スキーマ・純粋関数は `index.ts` から明示的名前付きエクスポートで公開する。
   - データ取得元など用途別に差し替わる外部依存を持つサービスは、引数渡し DI（`fn(payload, deps)`）で疎結合化し、具象依存の配線は `src/lib/<domain>/composition.ts`（Composition Root）へ集約する（例: `src/lib/epub/composition.ts` の `generateFeedEpub` / `generateDemoEpub`）。
   - アーキテクチャ境界・循環依存・Node 標準モジュール制限・`process.env` 直参照禁止・UI からの `fetch` 直呼び出し禁止・クライアントでの生 `.json()` / `.text()` / `JSON.parse()` 禁止・React／Next.js／JSDoc／AST 規約・`jsx-a11y` 静的アクセシビリティ検査（静止 JPEG 出力の Satori 表紙レンダラー `cover-renderer.tsx` のみ対象外）・テスト品質／表記規約（日本語タイトル・一時採番禁止・`node:fs/promises` モック禁止・`globalThis.fetch` 等の直接モック禁止）・Type-Aware Linting / 型チェック診断（`oxlint-tsgolint` + `options.typeAware: true` / `options.typeCheck: true`、`pnpm lint` 先頭で `next typegen` を実行）・未使用 `oxlint-disable` 検知は Oxlint で機械強制する（設定詳細は `.oxlintrc.json` を参照）。自作 JS プラグイン（`scripts/oxlint-plugin-*.mjs`）は `RuleTester` 単体テストで担保し、組み込みルール・外部プラグイン設定の発火確認（`oxlint 設定テスト`）は設定変更時に使い捨てで実施して PR 本文へ記録する。UI コンポーネント（`src/components/{atoms,molecules,organisms}`・`src/features/*/ui`）の 1:1 `*.test.tsx` コロケーションは `scripts/ui-test-colocation.test.ts`（`pnpm test:small`）で検証し、Client Component へのサーバー実装誤混入は `import "server-only"` により `pnpm build` と Vitest `medium` ブラウザテストで検知する。
2. **Zod v4 スキーマ定義と厳格バリデーション**:
   - クエリ・リクエストボディ・レスポンスおよび共通エラー（`BffErrorResponse`）の API 入出力スキーマを Zod v4（`.meta()`）で定義し、不正クエリ（範囲外・小数・日付逆転等）は HTTP `400` として拒否する。`/api/epub` と `/api/epub/demo` は共通の `EpubRequestBodySchema` を使用し、デモ時はサーバー側デモデータ定義から選択抽出する。
   - 書籍タイトル必須チェック（`validateEpubTitle`）や絞り込み期間チェック（`validateFeedFilter`）はクライアント UI と同一 Zod スキーマを `index.ts` 経由で共有する。
3. **共通 HTTP エラーマッピングと非公開 OpenAPI 3.1 生成**:
   - `@/lib/http/index.server`（`toApiErrorResponse`）と `@/lib/http`（`ApiValidationError` / `ApiUnauthorizedError` / `ApiErrorResponseSchema`）により、全 BFF ルートのステータスコードを `400` / `401` / `InstagramGraphApiError.recommendedHttpStatus` / `500` に統一する。
   - `scripts/openapi/bff-document.ts` に全 5 BFF エンドポイントを統合し（スキーマはクライアント共用 `index.ts` から参照）、`bff-document.test.ts` の自動ルート網羅・`/api/openapi*` 非公開テストと `pnpm lint:openapi`（Redocly CLI）で仕様の健全性と非公開方針を検証する。
4. **ドメイン別クライアント API ラッパー・構造化ロギングと遅延評価型環境変数検証**:
   - `src/lib/client/`（`api-client.ts`, `epub.ts`, `instagram.ts`, `user.ts`, `logger.ts`）にドメイン別の API 呼び出し・エラー詳細抽出・Zod ランタイムレスポンス検証およびブラウザ向け構造化ロガーを集約する（フロントエンド層からの `fetch` 直呼び出しおよび `api-client.ts` 以外のクライアントモジュールでの生 `.json()` / `.text()` / `JSON.parse()` 呼び出しは `pnpm lint` で禁止）。
   - `src/lib/env.ts` に遅延評価型 Zod v4 アクセサを集約し、URL・`LOG_LEVEL`（`silent` 対応）・`NEXT_PUBLIC_LOG_LEVEL` 等の環境変数を実行時検証する（`src/lib/env.ts` 以外のアプリコードでの `process.env` 直参照は `pnpm lint` で禁止）。
   - `.oxlintrc.json` の `eslint/no-console: "error"` により `app/**`・`src/**` の `console.*` 直書きを禁止し、サーバーは `@/lib/logger`（LogTape + Winston、本番 Cloud Logging 1 行 JSON、`import "server-only"`）、クライアントは `@/lib/client/logger`（LogTape + `getConsoleSink`）に統一する。

## 13. Architecture Decision Records (ADR)

設計上の意思決定ログは `docs/adr/` 配下に記録している。

- [ADR-0001: Instagram OAuth ログイン時の再認証制御とアカウント切り替え導線の設計](../adr/0001-instagram-oauth-login-and-account-switching.md)
- [ADR-0002: Next.js Route Handler の責務分離と Zod v4 ＋ `zod-openapi` による BFF 契約管理](../adr/0002-api-validation-and-openapi-architecture.md)
- [ADR-0003: EPUB 各ページタイトルの一括テンプレート設計と TSX 章レンダリングへの移行](../adr/0003-chapter-title-template-and-epub-tsx-rendering.md)
- [ADR-0004: BFF Route Handler の責務と「引数渡し DI ＋ `composition.ts`」によるサービス疎結合化](../adr/0004-bff-route-service-di-and-composition-root.md)
- [ADR-0005: 3 ストア対応 EPUB 3 固定レイアウト（写真集）アーキテクチャおよび `html-to-epub` パッチ運用方針](../adr/0005-fixed-layout-epub3-photo-book-architecture.md)
- [ADR-0006: OpenAPI 契約検証とモックサーバー／Vitest HTTP モックの標準化（`yaml` + `ajv` + `openapi-backend` + `msw`）](../adr/0006-openapi-contract-validation-and-mocking-architecture.md)
