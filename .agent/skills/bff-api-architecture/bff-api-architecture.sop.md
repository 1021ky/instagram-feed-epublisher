# BFF API 設計・実装 SOP

## Overview

`webapp/` 配下の Next.js BFF API（`app/api/**/route.ts`）、ドメインスキーマ／サービス（`src/lib/`）、OpenAPI 3.1 仕様書生成（`scripts/openapi/bff-document.ts`）、クライアント API ラッパー（`src/lib/client/`）、および環境変数検証（`src/lib/env.ts`）を新規作成・改修・リファクタリングする際の必須手順（Standard Operating Procedure）を定義します。

## Steps

### 1. Zod v4 スキーマと型・UI 共有ヘルパーの設計

- クエリパラメータ、リクエストボディ、およびレスポンスボディのスキーマを `webapp/src/lib/<domain>/*.schema.ts` に定義し、`.meta({ id, description, example })` を付与すること（MUST）。
- 不正入力は `ApiValidationError`（HTTP `400`）で厳格に拒否すること（MUST）。
- UI フォームと共通のバリデーションルールは同一 Zod スキーマから検証ヘルパーを公開して共有すること（MUST）。

### 2. アプリケーションサービスの分離・公開境界と薄層 Route Handler 実装

- `webapp/app/api/**/route.ts`（`/api/auth/[...all]` 除く）は HTTP 境界アダプターのみに限定し、`@/lib/<domain>/index.server` 経由のみでドメインを呼び出すこと（MUST）。
- 低レベル実装・外部通信クライアント・EPUB 組版内部モジュール・汎用並列基盤は `internal/` サブディレクトリ（`src/lib/internal/`, `src/lib/*/internal/`）へ分離し、各ドメインにクライアント共用 `index.ts` とサーバー専用 `index.server.ts`（先頭に `import "server-only";`）を明示的名前付きエクスポートで定義すること（MUST）。
- 同一ドメイン内部ファイル同士は相対パスで直接 import し、バレルを経由しないこと（MUST）。
- 差し替え可能な依存を持つサービスは引数渡し DI（`fn(payload, deps)`）とし、具象依存の配線は `src/lib/<domain>/composition.ts` へ分離すること（MUST — ADR-0004）。
- Node 標準モジュール（`node:fs` / `node:os` / `node:path` 等）および `internal/` 配下・非公開実装の Route Handler からの直接 import を禁止する（MUST NOT — `pnpm lint` で機械検証）。
- 例外処理は必ず `@/lib/http/index.server` の `toApiErrorResponse` へ委譲すること（MUST）。
- 実装ファイル内の全関数・型・クラス・コンストラクタに `export` の有無を問わず日本語 TSDoc を記載すること（MUST — `architecture/require-jsdoc`）。
- 単体・結合テストは `vitest-test-authoring` の古典派モック方針に従い、システム境界以外はモックせず実物を検証すること（MUST）。

### 3. OpenAPI 3.1 登録と外部仕様との棲み分け

- 全 BFF エンドポイント（`/api/auth/[...all]` 除く）を `webapp/scripts/openapi/bff-document.ts` に登録し、スキーマはクライアント共用公開口（`@/lib/<domain>`）のみから import すること（MUST）。
- `/api/openapi.json` 等の仕様書配信エンドポイントは公開しないこと（MUST NOT — `pnpm test:small` で機械検証）。
- `docs/openapi/instagram-graph-api.openapi.yaml` は外部 Meta API 専用に保つこと（MUST）。

### 4. クライアント API ラッパーと環境変数検証

- フロントエンド層からの `fetch` 直接呼び出しおよび `api-client.ts` 以外のクライアントモジュールでの生 `.json()` / `.text()` / `JSON.parse()` 呼び出しを禁止し（MUST NOT — `pnpm lint` で機械検証）、BFF 呼び出しは `webapp/src/lib/client/` へ集約して `api-client.ts` の共通エラー解析と Zod ランタイムレスポンス検証を適用すること（MUST）。
- `src/lib/env.ts` 以外のアプリケーションコードでの `process.env` 直接参照を禁止し（MUST NOT — `pnpm lint` で機械検証）、環境変数参照は `webapp/src/lib/env.ts` の遅延評価型 Zod v4 アクセサを経由すること（MUST）。

### 5. 品質ゲート実行

- `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm lint:openapi`, `pnpm lint:md`, `pnpm build` をすべてエラー 0 件で通過させること（MUST）。
