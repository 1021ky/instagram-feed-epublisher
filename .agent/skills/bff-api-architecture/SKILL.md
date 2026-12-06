---
name: bff-api-architecture
description: >-
  Standard Operating Procedure (Agent-SOP) for designing, implementing, and refactoring
  Next.js BFF Route Handlers, Zod v4 schemas, OpenAPI 3.1 contracts, client API wrappers,
  and environment variable validation in webapp/. Activate this skill whenever creating
  or modifying any BFF API endpoint or related schema/client module.
---

# BFF API 設計・実装 SOP

## Overview

`webapp/` 配下の Next.js BFF API（`app/api/**/route.ts`）、ドメインスキーマ／サービス（`src/lib/`）、OpenAPI 3.1 仕様書生成（`scripts/openapi/bff-document.ts`）、クライアント API ラッパー（`src/lib/client/`）、および環境変数検証（`src/lib/env.ts`）を新規作成・改修・リファクタリングする際の必須手順（Standard Operating Procedure）を定義します。[ADR-0002](../../../docs/adr/0002-api-validation-and-openapi-architecture.md) および [ADR-0004](../../../docs/adr/0004-bff-route-service-di-and-composition-root.md) に基づき、責務分離・サービス疎結合化（引数渡し DI ＋ `composition.ts`）・型安全性・OpenAPI 単一ソース化・統一エラー応答を担保します。

## Steps

### 1. Zod v4 スキーマと型・UI 共有ヘルパーの設計

入力検証・TypeScript 型・OpenAPI 3.1 仕様を `.meta()` 付き Zod v4 スキーマから単一ソース化します。

**Constraints:**

- クエリパラメータ、リクエストボディ、およびレスポンスボディのスキーマを `webapp/src/lib/<domain>/*.schema.ts` に定義し、すべての公開スキーマと主要プロパティに `.meta({ id, description, example })` を付与すること（MUST）。
- クエリパラメータやリクエストボディの不正値・範囲外・日付逆転等はフォールバック黙殺せず、`ApiValidationError`（`@/lib/http`）を送出して HTTP `400` を返すこと（MUST）。
- UI フォームでも検証が必要なルール（必須タイトル、日付範囲逆転チェック等）は、同一 Zod スキーマを使う検証関数（例: `validateEpubTitle`, `validateFeedFilter`）をクライアント共用公開口（`src/lib/<domain>/index.ts`）でエクスポートし、フロントエンドへ共有すること（MUST）。
- レイヤー間の循環依存（`import/no-cycle`）を起こさないよう、共通エラー・共通エラーレスポンスは `src/lib/http/`、汎用フォーマット・ソートは `src/lib/format/`、ドメイン共通スキーマは下位ドメイン側へ配置すること（MUST）。

### 2. アプリケーションサービスの分離・公開境界（`index.server.ts` / `internal/`）と薄層 Route Handler 実装

Route Handler を HTTP 境界のみに限定し、業務ロジック・外部 API 連携・リソース管理を `src/lib/` へ分離します。

**Constraints:**

- `webapp/app/api/**/route.ts`（`/api/auth/[...all]` 除く）は、①入力パース → ②認証（`resolveInstagramAccessToken`）→ ③配線済みサービス呼出 → ④ログ出力 → ⑤レスポンス返却（例外時は `toApiErrorResponse`）のみで構成し、ドメインへのアクセスはすべてサーバー専用公開口（`@/lib/<domain>/index.server`）経由とすること（MUST）。
- 低レベル実装・外部通信クライアント・EPUB 組版内部モジュール・汎用並列制御は `internal/` サブディレクトリ（`src/lib/internal/`, `src/lib/epub/internal/`, `src/lib/instagram/internal/`）へ配置し、`index.ts`（クライアント・サーバー共用）と `index.server.ts`（サーバー専用）を明示的な名前付きエクスポートで分離定義すること（MUST — `export *` 禁止）。
- サーバー専用公開口（`index.server.ts` および `src/lib/logger.ts`）の先頭には `import "server-only";` を記述すること（MUST）。同一ドメイン内のファイル同士は循環参照とバレル肥大化を避けるため相対パスで直接 import すること（MUST）。
- データ取得元やロガー等の差し替え可能な依存を持つサービスは、サービス側でポート型を定義した引数渡し DI（`fn(payload, deps)`）とし、具象依存の配線は `src/lib/<domain>/composition.ts`（Composition Root）へ分離すること（MUST — ADR-0004）。
- Route Handler から Node 標準モジュール（`node:fs` / `node:fs/promises` / `node:os` / `node:path` 等）や内部基盤（`@/lib/internal/**`, `@/lib/*/internal/**`）・ドメイン非公開実装を直接 import してはならない（MUST NOT — `pnpm lint` で機械検証）。
- Route Handler の `catch` ブロック内で `NextResponse.json({ error: ... })` を手書きしてはならない（MUST NOT — `pnpm lint` で機械検証）。必ず `@/lib/http/index.server` の `toApiErrorResponse` を呼び出すこと（MUST）。
- 認証失敗（未ログイン・セッション内トークン欠落）は `ApiUnauthorizedError` を送出し、HTTP `401` として統一すること（MUST）。

### 3. OpenAPI 3.1 登録と外部仕様との棲み分け

内部 BFF 仕様と外部 Meta API 仕様の役割を明確に分離し、契約テストで登録漏れを自動検知します。

**Constraints:**

- 新規・変更した BFF エンドポイント（`/api/auth/[...all]` 除く）は必ず `webapp/scripts/openapi/bff-document.ts` に登録し、Node スクリプトから安全に読み込めるクライアント共用公開口（`@/lib/<domain>`）のみからスキーマを import すること（MUST）。
- 本番サーバーに `/api/openapi.json` 等の仕様書配信エンドポイントは公開しないこと（MUST NOT — ADR-0002、`pnpm test:small` で機械検証）。
- 外部 Meta OAuth / Graph API 契約（`docs/openapi/instagram-graph-api.openapi.yaml`）に内部 BFF エンドポイントや BFF 専用スキーマを混在させてはならない（MUST NOT）。
- `webapp/scripts/openapi/bff-document.test.ts` の自動ルート網羅・非公開検証テストおよび Route Handler 結合テスト（`assertValidOpenApiSchema(buildBffOpenApiDocument(), ...)`）で契約適合を検証すること（MUST）。

### 4. クライアント API ラッパーと環境変数アクセサの整合

クライアント呼び出しと環境変数参照の重複・型ズレ・サイレント障害を防ぎます。

**Constraints:**

- UI / Feature 層から直接 `fetch` を呼び出してはならない（MUST NOT — `pnpm lint` で機械検証）。BFF 呼び出しは `webapp/src/lib/client/` に専用ラッパー関数を配置し、`api-client.ts` の `extractApiErrorDetail` と `parseValidatedJsonResponse` を用いてエラー解析と Zod ランタイムレスポンス検証を行うこと（MUST — `api-client.ts` 以外のクライアントモジュールでの生 `.json()` / `.text()` / `JSON.parse()` 呼び出しは `pnpm lint` で禁止）。
- リクエスト／レスポンス型は Zod スキーマの推論型（`z.input` / `z.output`）と整合させること（MUST）。
- `src/lib/env.ts` 以外のアプリケーションコードで `process.env` を直接参照してはならない（MUST NOT — `pnpm lint` で機械検証）。必ず `webapp/src/lib/env.ts` の遅延評価型 Zod v4 アクセサ経由で取得・検証すること（MUST）。

### 5. 機械的品質ゲートとセルフレビュー

変更完了前に以下の品質ゲートをすべてエラー 0 件で通過させます。

```bash
pnpm test
pnpm lint
pnpm typecheck
pnpm format:check
pnpm lint:openapi
pnpm lint:md
pnpm build
```

#### セルフレビューチェックリスト

> [!NOTE]
> 依存境界・Node 標準モジュール直 import・手書きエラー JSON・`process.env` 直参照・フロントエンドからの `fetch` 直呼び出し・クライアント内生 `.json()` / `.text()` / `JSON.parse()` 迂回・未使用 `oxlint-disable` 残存（`pnpm lint`）、および BFF ルート網羅・`/api/openapi*` 非公開制約・`import "server-only"` ガード（`pnpm test:small`）は機械検証されます。目視セルフレビューでは意味的品質に集中してください。

- [ ] Route Handler にビジネスロジックやドメイン判断が漏れ出ていないか？
- [ ] クエリ・ボディ・レスポンスの Zod v4 スキーマに `.meta()` が付与され、不正入力で `400` が返るか？
- [ ] `docs/openapi/instagram-graph-api.openapi.yaml` に内部 BFF 定義が混入していないか？
- [ ] クライアント API ラッパーが共通エラー解析（`extractApiErrorDetail`）と Zod ランタイム検証（`parseValidatedJsonResponse`）を利用し、UI フォームと共通バリデーションを共有しているか？
- [ ] `export` の有無を問わず全関数・型・インターフェース・クラス・コンストラクタに日本語 TSDoc が記載され、`architecture/require-jsdoc` の警告が変更対象ファイルで 0 件か？
- [ ] 全テストが `vitest-test-authoring` SOP（日本語表記・`it.each` パラメータ化・Small/Medium 共通の古典派モック方針＝システム境界以外はモックしない）に準拠しているか？

## Examples

### Good Example: 薄層 Route Handler

```typescript
/**
 * @file Instagram 投稿一覧取得 API ルート (`GET /api/instagram/media`)。
 */
import { NextResponse } from "next/server";
import { resolveInstagramAccessToken } from "@/lib/auth/index.server";
import { toApiErrorResponse } from "@/lib/http/index.server";
import {
  fetchFilteredInstagramMedia,
  parseInstagramMediaQuery,
} from "@/lib/instagram/index.server";
import { getLogger } from "@/lib/logger";

const logger = getLogger("api.instagram.media");

export async function GET(request: Request) {
  try {
    const filter = parseInstagramMediaQuery(new URL(request.url).searchParams);
    const accessToken = await resolveInstagramAccessToken(request);
    const { items } = await fetchFilteredInstagramMedia({ accessToken, filter });
    return NextResponse.json({ items });
  } catch (error) {
    return toApiErrorResponse(error, logger, "Feed request failed");
  }
}
```

### Bad Example: 責務混在・手書きエラー応答（禁止）

```typescript
// ❌ NG: Route Handler 内でクエリを手書きパースし、catch 内で生 NextResponse.json({ error }) を返している
export async function GET(request: Request) {
  try {
    const limit = Number(new URL(request.url).searchParams.get("limit") ?? "20");
    // ... 直接 Graph API やファイル I/O を操作 ...
    return NextResponse.json({ limit });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 401 });
  }
}
```
