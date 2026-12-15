# instagram-feed-epublisher

Instagram の投稿を収集・フィルタリングし、EPUB（電子書籍）としてまとめてダウンロードできる Web アプリケーションです。
Next.js (App Router) + TypeScript + Better Auth を採用し、同一オリジンでセキュアに UI と API（フィード取得・EPUB 生成）を提供します。

---

## 1. このリポジトリで管理しているもの

- **Web アプリケーション本体 (`app/`・`src/`)**: Next.js (App Router) によるフロントエンド、Better Auth を用いた Instagram SSO、フィード取得・EPUB 生成 API Route。
- **EPUB レイアウトスタイル・テンプレート (`book_layout/`)**: 固定レイアウト EPUB 3 用の共通スタイルシート（`layout.css`）および 3 ストア準拠 EJS テンプレート（`templates/`）。
- **依存ライブラリパッチ (`patches/`)**: `@lesjoursfr/html-to-epub` への EPUB 3 固定レイアウト対応 `pnpm patch`（Upstream 取り込みまでの暫定管理）。
- **設計・運用ドキュメント (`docs/`)**: 要件定義、アーキテクチャ、データフロー、ER図・フローチャート等の設計資産（`docs/designdoc/`）およびドキュメント更新ポリシー。
- **プロジェクト共通スクリプト (`scripts/`)**: Mermaid 図面検証等のリポジトリ共通スクリプト。
- **CI/CD ワークフロー (`.github/workflows/`)**: GitHub Actions によるコード・Markdown・Mermaid・型・テストの総合自動検証。

---

## 2. ディレクトリ構成

```text
.
├── .agent/skills/        # AIエージェント向けスキル定義・標準作業手順書 (Agent-SOP / verification-gate 等)
├── .github/              # GitHub Actions CI ワークフロー、エージェント向け指示定義
├── .husky/               # Git フック（pre-commit: lint-staged / pre-push: pnpm verify）
├── AGENTS.md             # AIエージェント向け共通ガイドライン・完了前検証ゲート参照
├── app/                  # Next.js App Router のページ・API Route Handler
├── book_layout/          # 固定レイアウト EPUB 3 用の CSS・EJS テンプレート
├── patches/              # 依存ライブラリ（html-to-epub）への pnpm パッチ
├── docs/                 # 設計資産・ドキュメント更新ポリシー
│   ├── adr/              # アーキテクチャ決定記録 (ADR)
│   ├── designdoc/        # 設計ドキュメント・Mermaid 図面
│   │   ├── designDoc.md      # Webapp 詳細設計書
│   │   ├── infra-designdoc.md # インフラ基本設計書・運用手順
│   │   ├── ui-ux-guidelines.md # UI/UX 設計ガイドライン
│   │   ├── erDiagram.mmd     # データモデル・ER図
│   │   ├── flowchart LR.mmd  # ユーザーフロー図
│   │   └── sequenceDiagram.mmd # 認証・API連携シーケンス図
│   ├── openapi/          # 外部・内部 API 契約定義 (OpenAPI 3.1)
│   │   ├── instagram-graph-api.openapi.yaml # Instagram Graph API / モック契約スキーマ
│   │   ├── bff-api.openapi.json # BFF API OpenAPI 3.1.0 仕様書（自動生成 / Git 管理外）
│   │   └── index.html           # BFF API 静的 HTML ドキュメント（自動生成 / Git 管理外）
│   └── documentation-policy.md # ドキュメント更新ポリシー
├── public/               # Next.js 静的アセット・フォント
├── scripts/              # 開発・OpenAPI・静的検査スクリプト
├── src/                  # UI コンポーネント、機能、ドメインライブラリ
├── e2e/                  # Playwright E2E テスト
├── package.json          # アプリ依存関係・開発コマンド
├── pnpm-lock.yaml        # 依存 lockfile
├── pnpm-workspace.yaml   # pnpm ビルドスクリプト許可設定
├── next.config.mjs       # Next.js 設定
└── tsconfig.json         # TypeScript 設定
```

`app/` と `src/` をルート直下に置く単一 Next.js アプリ構成です。依存関係のインストールと開発コマンドはすべてリポジトリルートで実行します。

---

## 3. アプリ・設計概要ドキュメント

システムの設計思想、データモデル、認証・通信フロー、運用の詳細は以下のドキュメントを参照してください：

- 📘 [Webapp 詳細設計書](docs/designdoc/designDoc.md)
  - 目的・要件、モジュール構成、技術選定の経緯（Vite から Next.js への移行、Instagram Login 対応）、トラブルシューティング。
- ☁️ [インフラ基本設計書・運用手順](docs/designdoc/infra-designdoc.md)
  - Cloud Run, Secret Manager, WIF, Terraform によるインフラ構成、設計判断の根拠（なぜこの設定なのか）、恒久的メンテナンス手順。
- 🎨 [UI/UX 設計ガイドライン](docs/designdoc/ui-ux-guidelines.md)
  - プロダクト哲学（作り込むツールを目指さない）、ターゲットユーザー、デザインシステム（Apple HIG基調×Instagramアクセント）、各画面の役割、レイアウト規約。
- 🔀 [ユーザーフロー図 (Mermaid)](docs/designdoc/flowchart%20LR.mmd)
  - ログインから条件指定、フィード取得、EPUB ダウンロードまでの全体フロー。
- 🗂 [データモデル・ER図 (Mermaid)](docs/designdoc/erDiagram.mmd)
  - ユーザー、アカウント、セッション、Instagram メディア等の関連図。
- 🔄 [処理シーケンス図 (Mermaid)](docs/designdoc/sequenceDiagram.mmd)
  - Next.js フロントエンド、Better Auth、Instagram Graph API 間の認証・データ取得シーケンス。
- 📜 [ドキュメント更新ポリシー](docs/documentation-policy.md)
  - 人間および AI エージェントが遵守すべきドキュメント配置、更新義務、品質基準（Markdown / Mermaid の検証ルール）。
- 🏛 [アーキテクチャ決定記録 (ADR)](docs/adr/)
  - [ADR-0001: Instagram OAuth ログイン時の再認証制御とログアウト通知の設計](docs/adr/0001-instagram-oauth-login-and-account-switching.md)
  - [ADR-0002: Next.js Route Handler の責務分離と Zod v4 ＋ `zod-openapi` による BFF 契約管理](docs/adr/0002-api-validation-and-openapi-architecture.md)
  - [ADR-0003: EPUB 各ページタイトルの一括テンプレート設計と TSX 章レンダリングへの移行](docs/adr/0003-chapter-title-template-and-epub-tsx-rendering.md)
  - [ADR-0004: BFF Route Handler の責務と「引数渡し DI ＋ `composition.ts`」によるサービス疎結合化](docs/adr/0004-bff-route-service-di-and-composition-root.md)
  - [ADR-0005: 3 ストア対応 EPUB 3 固定レイアウト（写真集）アーキテクチャおよび `html-to-epub` パッチ運用方針](docs/adr/0005-fixed-layout-epub3-photo-book-architecture.md)

---

## 4. 前提環境

開発を始めるにあたり、以下の環境・アカウントが必要です：

### 開発ツール・ランタイム

- **Node.js**: リポジトリ直下の [`.node-version`](.node-version) 準拠（`package.json` の `engines.node` 参照）
- **パッケージマネージャー**: `pnpm`（`package.json` の `packageManager` 準拠）
- **[mkcert](https://github.com/FiloSottile/mkcert)**: ローカル開発環境で HTTPS を有効化するために必要（Instagram OAuth は HTTPS が必須）

### 外部アカウント・権限

- **[Meta for Developers](https://developers.facebook.com/apps/) アカウント**:
  - アプリタイプ「ビジネス (Business)」でアプリを作成し、「Instagram（Instagram API with Instagram Login）」を追加できること。
- **Instagram プロアカウント**:
  - ログインに使用するアカウントは、通常の個人用アカウントではなく **プロアカウント（ビジネスまたはクリエイター）** である必要があります（Instagram アプリから無料で切替可能）。

---

## 5. セットアップ & 開発手順

### ステップ 1: 依存関係のインストール

```bash
pnpm install
```

（`pnpm-workspace.yaml` の `allowBuilds` により `puppeteer` のビルドスクリプトが自動許可されます。）

### ステップ 2: ローカル HTTPS 証明書の作成 (mkcert)

Instagram OAuth では、ローカル開発環境（127.0.0.1）であっても HTTPS 通信が必須となります。

```bash
# mkcert が未導入の場合 (macOS 例)
brew install mkcert

# ローカル認証局のインストール（初回のみ）
mkcert -install

# certs に 127.0.0.1 と localhost 用証明書を生成
mkdir -p certs
mkcert -cert-file certs/localhost.pem -key-file certs/localhost-key.pem 127.0.0.1 localhost
```

### ステップ 3: Meta for Developers（Instagram ログイン）の設定

1. **アプリ作成**:
   - [Meta for Developers](https://developers.facebook.com/apps/) にアクセスし、アプリを作成します（タイプは **ビジネス** を推奨）。
   - 左メニューから「Instagram（Instagram API with Instagram Login）」を追加します。
2. **有効な OAuth リダイレクト URI の登録**:
   以下の両方の画面で、`https://127.0.0.1:3000/api/auth/callback/instagram` を追加して保存します：
   - 「Instagram」➔「API設定」➔「有効なOAuthリダイレクトURI」
   - 「Facebookログイン」➔「設定」➔「有効なOAuthリダイレクトURI」
3. **Instagram テスターの追加（開発モード時）**:
   - Meta Developers の左メニュー「アプリの役割」➔「役割」➔「Instagramテスター」に、ログインに使用する Instagram アカウントを追加します。
   - Instagram 側（Web またはアプリの 設定 ➔「ウェブサイトのアクセス許可」➔「アプリとウェブサイト」➔「テスターへの招待」）で招待を承認します。

### ステップ 4: 環境変数の設定 (`.env.local`)

`.env.local` ファイルを作成し、以下の値を設定します：

```env
# Meta Developers（Instagram API 設定）のクレデンシャル
INSTAGRAM_CLIENT_ID=あなたのInstagramアプリID
INSTAGRAM_CLIENT_SECRET=あなたのInstagramアプリシークレット

# Better Auth の設定
BETTER_AUTH_SECRET=32文字以上のランダム文字列（例: openssl rand -base64 32 で生成）
BETTER_AUTH_URL=https://127.0.0.1:3000

# 法的ページ等のお問い合わせ窓口フォーム（任意・未設定時は GitHub Issues）
# NEXT_PUBLIC_CONTACT_FORM_URL=https://forms.gle/xxxxxx

# ログ出力レベル設定（任意）
# LOG_LEVEL=debug
# NEXT_PUBLIC_LOG_LEVEL=debug
```

#### 各環境変数の取得元・注意点

| 環境変数名                     | 取得元 / 設定方法                                                                                | 説明・注意点                                                                                                                                                                                                             |
| :----------------------------- | :----------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INSTAGRAM_CLIENT_ID`          | [Meta for Developers](https://developers.facebook.com/apps/) ➔ アプリ ➔「Instagram」➔「API設定」 | **Instagram アプリ ID**（数値）。<br>⚠️ 親の Meta (Facebook) アプリID（「ベーシック」に表示されるID）を設定すると `Invalid platform app` エラーになります。必ず **Instagram API 設定側** の ID を指定してください。      |
| `INSTAGRAM_CLIENT_SECRET`      | 同上（「Instagram」➔「API設定」）                                                                | **Instagram アプリシークレット**。「表示」を押してコピーします。                                                                                                                                                         |
| `BETTER_AUTH_SECRET`           | ローカルで生成                                                                                   | ターミナルで `openssl rand -base64 32` を実行して得られた文字列を設定します。                                                                                                                                            |
| `BETTER_AUTH_URL`              | 固定値                                                                                           | ローカル開発時は `https://127.0.0.1:3000` を設定します。                                                                                                                                                                 |
| `NEXT_PUBLIC_CONTACT_FORM_URL` | Googleフォーム等のURL（任意）                                                                    | 法的・ポリシーページに表示するお問い合わせフォームのURL。未設定時はリポジトリの GitHub Issues がフォールバックされます（本番環境では GitHub Actions の Repository Variables に設定することでビルド時に埋め込まれます）。 |
| `LOG_LEVEL`                    | `trace` / `debug` / `info` / `warning` / `error` / `fatal` / `silent`（任意）                    | サーバー側ロガー（`src/lib/logger.ts`）の最小出力レベル。未設定時は `info`（テスト時は `silent`）。本番環境では Cloud Logging 互換の 1 行 JSON を stdout 出力し、`silent` 指定時は stdout・ファイル出力を抑止します。    |
| `NEXT_PUBLIC_LOG_LEVEL`        | `debug` / `info` / `warn` / `error` / `silent`（任意）                                           | ブラウザ側ロガー（`src/lib/client/logger.ts`）の最小出力レベル。未設定時は本番 `warn`・開発 `debug`・テスト `silent`。Playwright E2E 実行時は自動で `silent` が注入されます。                                            |

### ステップ 5: 開発サーバーの起動

開発サーバーの起動方法は、**ローカル環境（ホスト）直実行** または **Docker Compose** のいずれかを選択できます。どちらも HTTPS（`https://127.0.0.1:3000`）およびホットリロード（Fast Refresh）に対応しています。

#### パターン A: ローカル環境で直接起動

```bash
# プロジェクトルートから実行
pnpm dev
```

#### パターン B: Docker Compose で起動（推奨）

コンテナ内で隔離された Node.js 環境（`Dockerfile.dev` 準拠）で起動します。ホスト側のソースコード変更が即座にホットリロードされます。

```bash
# プロジェクトルートから実行
docker compose up
```

起動後、ブラウザで **`https://127.0.0.1:3000`** にアクセスし、「Instagramでログイン」から動作確認を行ってください。

---

## 6. コード品質と開発コマンド

### Git Hooks（Pre-commit / Pre-push）

このリポジトリでは Husky を設定しており、コミット時およびプッシュ時に品質チェックが自動実行されます：

#### Pre-commit（`.husky/pre-commit` + `lint-staged`）

コミット時にステージされたファイルに対して自動的にフォーマットと検証が実行されます：

- **TypeScript / JavaScript** (`*.{js,jsx,ts,tsx}`): `oxlint --fix` による静的解析自動修正 ＋ `oxfmt --write` によるコード整形
- **Markdown** (`*.md`): `oxfmt --write` による整形 ＋ `markdownlint-cli2 --fix` による構文チェック・自動修正
- **Mermaid 図面** (`*.mmd`): `scripts/check-mermaid.mjs`（`mmdc`）による構文解析・画像変換検証
- **Terraform** (`*.tf`): `terraform fmt` によるインフラコードの自動整形

#### Pre-push（`.husky/pre-push`）

`git push` の直前に `pnpm verify`（ビルドキャッシュ削除 `clean`・全 Lint・フォーマット・型チェック・Mermaid 検証・本番ビルド・Small/Medium/Large 全テスト・Docker ビルド）が自動実行されます。検証に失敗した場合はプッシュがブロックされます。

> [!NOTE]
> AI エージェント実行シェル（サンドボックス制限やローカルプロキシ＋動的 CA 注入環境）から `pnpm verify` / `git push` を実行すると、macOS 版 `docker-buildx` との証明書検証干渉等により `pnpm docker:build` が `x509` エラーで失敗する場合があります（[Issue #220](https://github.com/1021ky/instagram-feed-epublisher/issues/220)）。その場合は `--no-verify` 等でスキップせず、ホストの通常ターミナルから `pnpm verify` / `git push` を実行してください。

### 主な開発コマンド

すべてのコマンドは **プロジェクトルート** から直接実行できます：

```bash
# 開発サーバー起動 (HTTPS: https://127.0.0.1:3000)
pnpm dev

# Next.js ビルドキャッシュ (.next / .next-e2e) の削除
pnpm clean

# 本番用ビルド（クリーンビルドは pnpm build:clean）
pnpm build

# 本番 Dockerfile のビルド検証
pnpm docker:build

# 完了前フル検証ゲート（clean -> verify:no_clean の全件実行）
pnpm verify

# キャッシュ削除なしのフル検証（lint -> check -> build -> test -> docker:build）
pnpm verify:no_clean

# 全種別の Lint 実行（lint:code && lint:md && lint:openapi）
pnpm lint

# 個別 Lint 実行
pnpm lint:code    # アプリケーションコードの静的解析 (oxlint)
pnpm lint:md      # Markdown の Lint 実行 (markdownlint-cli2)
pnpm lint:md:fix  # Markdown の Lint 自動修正
pnpm lint:openapi # OpenAPI 3.1 仕様書の妥当性検証 (redocly lint)

# フォーマット・型・Mermaid の一括チェック（format:check && typecheck && check:mermaid）
pnpm check

# 個別チェック・フォーマット実行
pnpm format        # コード・Markdown のフォーマット実行 (oxfmt)
pnpm format:check  # フォーマットチェックのみ
pnpm typecheck     # 型チェック実行 (next typegen + tsc --noEmit)
pnpm check:mermaid # Mermaid 図面の変換チェック (mmdc / 必要時は PUPPETEER_EXECUTABLE_PATH を指定)

# Terraform のフォーマット・構文検証
pnpm terraform:fmt
pnpm terraform:fmt:check
pnpm terraform:validate

# テスト実行 (Small -> Medium -> Large 全件)
pnpm test

# 粒度別テスト実行
pnpm test:small   # Small テスト (Node / Vitest)
pnpm test:medium  # Medium テスト (Browser Mode / Vitest)
pnpm test:large   # Large テスト (Playwright E2E + OpenAPI ローカルモックサーバー / NEXT_DIST_DIR=.next-e2e)

# BFF API OpenAPI 仕様書 (JSON / Redocly 静的 HTML) の生成
pnpm doc:apischema
```

---

## 7. 今後やりたいこと (Roadmap / TODO)

- [x] **Playwright による E2E テスト基盤の整備**
  - Page Object Model (POM) + Custom Fixture 構造、Oxlint（組み込みルール ＋ `eslint-plugin-playwright`）による静的コード解析、および OpenAPI 3.1 モックサーバー連携による安全なフルスタック E2E スイートを構築済み。
- [ ] **EPUB 生成プレビュー・プログレス表示の向上**
  - 多数の画像を含む投稿の取得・変換時の進捗状況（プログレスバー）やエラーハンドリングの強化。
- [x] **本番デプロイ環境の整備（Google Cloud Run）**
  - Docker マルチステージビルド、Secret Manager、Workload Identity Federation による自動 CI/CD を構築済み。

---

## 8. 本番運用・デプロイ (Google Cloud Run)

本番環境は **Google Cloud Run**（東京リージョン: `asia-northeast1`）で運用され、独自ドメイン **`https://feedstobook.ksanchu.page`** で公開されます。

### 特徴

- **ゼロスケール運用**: リクエストがない待機時はインスタンス数を 0 に保ち、運用コストを最小化。
- **キーレス CI/CD**: Workload Identity Federation (OIDC) を利用し、永続的なサービスアカウントキーを発行せずに GitHub Actions から自動デプロイ。
- **Secret Manager 連携**: Instagram API キーやセッション暗号化鍵などの機密情報を安全に注入。

### 詳細な設計仕様・運用メンテナンス手順

インフラアーキテクチャ、各コンポーネントの設計根拠、シークレット更新・独自ドメイン有効化等の運用手順は以下を参照してください：

- 📖 [インフラ基本設計書・運用手順 (docs/designdoc/infra-designdoc.md)](docs/designdoc/infra-designdoc.md)
