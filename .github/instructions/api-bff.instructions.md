---
description: "Next.js BFF API の責務分離・Zod v4 検証・OpenAPI 3.1 単一ソース管理・環境変数検証の標準規約"
applyTo: ["webapp/app/api/**/*.ts", "webapp/src/lib/**/*.ts", "webapp/scripts/openapi/**/*.ts"]
---

# BFF API 設計・実装規約（AIエージェント向け指示）

`webapp/app/api/`・`webapp/src/lib/`・`webapp/scripts/openapi/` 配下の BFF API・スキーマ・クライアントラッパー・環境変数参照を作成または変更する際は、以下のルールを**必ず（MUST）**遵守してください。

## 1. Agent-SOP スキルの必須参照

BFF API の新規作成・改修・リファクタリングに着手する前に、必ず [`.agent/skills/bff-api-architecture/SKILL.md`](../../.agent/skills/bff-api-architecture/SKILL.md) を読み、定義された設計手順とチェックリストに従うこと。

## 2. Next.js Route Handler の薄層化（責務分離）

- `webapp/app/api/**/route.ts`（Better Auth 管理下の `/api/auth/[...all]` を除く）は **HTTP 境界アダプターのみ** に限定すること。
  - 許可される責務: 入力パース（Zod パーサー呼出）・認証（`resolveInstagramAccessToken`）・アプリケーションサービス呼出・構造化ログ・HTTP レスポンス／エラー変換。
  - 禁止される責務: ビジネスロジック、一時ディレクトリ作成・削除（`node:fs` / `node:os` / `node:path`）、低レベルクライアント／ビルダー・材料準備モジュール（`epub-builder`, `epub-material-preparer`, `chapter-preparer`, `concurrency`, `meta-api-client`）の直接呼び出し、手書きバリデーション、Cookie 失効ロジックの直書き。これらは必ず `webapp/src/lib/<domain>/` へ分離する。
- **サービス疎結合化（ADR-0004）**: データ取得元やロガー等の差し替え可能な依存を持つサービスは、使う側（Service 側）にポート型を定義し、第 2 引数で依存を受け取る**引数渡し DI（`fn(payload, deps)`）**で実装すること。具象依存の配線は `webapp/src/lib/<domain>/composition.ts`（Composition Root）へ分離し、`route.ts` は配線済み関数のみを呼び出すこと。
- Oxlint カスタムルール `architecture/no-low-level-io-in-api-route` および `architecture/no-raw-error-json-in-api-route` により静的強制される。

## 3. Zod v4（`.meta()`）＋ `zod-openapi` による単一ソース化

- リクエスト入力（JSON ボディ・クエリパラメータ）、レスポンスペイロード、および共通エラー（`ApiErrorResponseSchema`）は `.meta()` 付き Zod v4 スキーマから単一ソース化し、TypeScript 型は `z.input` / `z.output` から導出すること。
- クエリパラメータ・リクエストボディの不正値や境界違反は黙殺・フォールバックせず、`ApiValidationError`（HTTP `400`）として厳格に拒否すること。
- 必須チェック・日付範囲制約など UI フォームと共通のバリデーションルールは、同一 Zod スキーマから検証ヘルパー（`validateEpubTitle`, `validateFeedFilter` 等）を公開してクライアント／サーバー間で共有すること。
- 全 BFF エンドポイント（`/api/auth/[...all]` 除く）を `webapp/scripts/openapi/bff-document.ts` へ登録し、`webapp/scripts/openapi/bff-document.test.ts` の自動網羅チェックおよび `pnpm lint:openapi`（Redocly CLI）を通過させること。
- **非公開方針（ADR-0002）**: BFF は内部専用 API であるため、本番サーバーに `/api/openapi.json` 等の仕様書配信エンドポイントは公開しない。仕様書生成は `pnpm doc:apischema` で行う。
- **外部仕様との分離**: `docs/openapi/instagram-graph-api.openapi.yaml` は外部 Meta (Instagram) OAuth / Graph API 専用として維持し、内部 BFF 定義を混在させない。

## 4. 統一エラーマッピング（`toApiErrorResponse`）

- すべての BFF Route Handler の `catch` ブロックは `@/lib/http/error-response` の `toApiErrorResponse` を使用すること（`NextResponse.json({ error: ... })` の手書き禁止）。
- HTTP ステータス設計は以下の通り統一する:
  - `400`: `ApiValidationError`（およびサブクラス）・`SyntaxError`
  - `401`: `ApiUnauthorizedError`（未ログイン・セッション内トークン欠落）
  - `InstagramGraphApiError.recommendedHttpStatus`（`400` / `401` / `429` / `502` / `504`）
  - `500`: 上記以外の予期せぬエラー（構造化ログに `stack` を付与、クライアントには安全なメッセージのみ返却）

## 5. クライアント API ラッパーと環境変数検証

- フロントエンドから BFF を呼び出す際は直接 `fetch` を散在させず、`webapp/src/lib/client/` のラッパー経由とし、`api-client.ts` の共通エラー解析（`extractApiErrorDetail`）およびレスポンスの Zod ランタイム検証（`parseValidatedJsonResponse`）を適用すること。
- サーバー／クライアントの環境変数参照は `process.env` を各所へ直書きせず、`webapp/src/lib/env.ts` の遅延評価型 Zod v4 アクセサ経由で行うこと（ビルド時・テスト時のクラッシュを避けつつ URL・enum 形式を検証する）。

## 6. TSDoc 規約・古典派テスト方針との連携

- **TSDoc / JSDoc（`documentation.instructions.md` / `architecture/require-jsdoc`）**: 実装ファイル内の `function` / `interface` / `type` / `class` / メソッド（`constructor` 含む）には、`export` の有無を問わず日本語 TSDoc を必ず記載し、変更対象ファイルで `architecture/require-jsdoc` の警告を 0 件に保つこと。
- **古典派テスト方針（`testing.instructions.md` / `vitest-test-authoring`）**: Route Handler・サービス・クライアントラッパーのテストでは、モックをシステム境界（`globalThis.fetch`, `graph-client`, `session-service`, `auth` 等の外部 I/O）のみに限定し、内部モジュールや `node:fs/promises` をモックせず実物を動かして検証すること。

## 7. 完了前の必須品質ゲート

変更完了前に以下を実行し、すべてエラー 0 件であることを確認すること:

- `pnpm test`（または `pnpm test:small` + 影響範囲の `pnpm test:medium` / `pnpm test:large`）
- `pnpm lint`
- `pnpm typecheck`
- `pnpm format:check`
- `pnpm lint:openapi`
- `pnpm lint:md`
