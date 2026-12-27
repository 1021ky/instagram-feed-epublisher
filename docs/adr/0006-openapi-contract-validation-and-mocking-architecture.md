# ADR-0006: OpenAPI 契約検証とモックサーバー／Vitest HTTP モックの標準化（`yaml` + `ajv` + `openapi-backend` + `msw`）

- **ステータス**: Accepted（実装済み）
- **日付**: 2026-12-26
- **関連 ADR**: [ADR-0002](0002-api-validation-and-openapi-architecture.md) / [ADR-0004](0004-bff-route-service-di-and-composition-root.md)

## 1. 背景 (Context)

外部 Meta (Instagram) Graph API のモックおよび OpenAPI 3.1 契約検証・Vitest HTTP モックには、以下の課題が蓄積していた。

1. **自前の YAML パーサ・JSON Schema バリデータの保守負担**: `scripts/openapi-contract.mjs`（392 行）が独自 YAML パーサ（`parseSimpleYaml`）と独自 JSON Schema バリデータ（`validateOpenApiSchema`）を抱え、OpenAPI 3.1 仕様変更やキーワード拡張時に見落とし・不具合が生じやすい。
2. **モックサーバーの肥大化と可読性低下**: `scripts/mock-instagram-server.mjs`（449 行）の `handleMockInstagramRequest` 内に `if (request.method === ... && url.pathname === ...)` 分岐が直列に並び、どのエンドポイントがどう振る舞うか俯瞰しにくく、OpenAPI YAML のパス／必須パラメータとも自動連動していない。
3. **Vitest テスト全体の HTTP モックのばらつき**: Small / Medium の **23 テストファイル** で `originalFetch` の退避・復元と `globalThis.fetch = vi.fn(...)` が個別に手書きされており、書き方やフェイク `Response` の完全性（`json()` / `text()` の片落ち等）が担当者・AI エージェントごとに揺れやすい。
4. **機械強制の欠如**: `scripts/oxlint-plugin-testing.mjs` で日本語タイトル・一時採番禁止・`node:fs/promises` モック禁止は自動強制できている一方、HTTP モックの記法には機械ゲートが存在しない。

本 ADR では、**「自前実装を最小化して既製ライブラリへ寄せる」** こと、および **「誰が／どの AI エージェントが書いても同じ構造・同じ品質になる」** ことを目的に、OpenAPI 契約検証とテストモックの標準アーキテクチャを定める。

---

## 2. 検討した選択肢 (Options Considered)

### 2.1 モックサーバーと OpenAPI 検証の方式

| 案                                                            | 概要                                                                                                                       | メリット                                                                                                                                                            | デメリット                                                                                     |
| :------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------- |
| **案 1: ゼロ依存のルートマップ / `switch` ＋ 関数分離**       | 自前 `openapi-contract.mjs` を維持し、`mock-instagram-server.mjs` 内の関数分離だけを行う                                   | 依存追加ゼロ、既存互換が最も高い                                                                                                                                    | 自前 YAML パーサ／バリデータ（392 行）と手動ルーティング同期が残る                             |
| **案 2: 軽量ルーター（`Hono` 等）導入**                       | `app.get` / `app.post` でルーティングのみ整理する                                                                          | 宣言的で読みやすい                                                                                                                                                  | OpenAPI YAML からの自動ルーティング／検証は依然として別途必要                                  |
| **案 3: `fastify` ＋ `fastify-openapi-glue`**                 | HTTP 基盤ごと Fastify に置換し、`operationId` メソッドと OpenAPI を直結する                                                | `node:http` 変換も削減できる                                                                                                                                        | 依存が重く、既存の Web 標準 `Request -> Response` テスト構造からインターフェースが大きく変わる |
| **案 4: `yaml` + `ajv` + `openapi-backend` ＋ `msw`（採用）** | 自前パーサ／バリデータ／ルーティングを既製ライブラリへ置き換え、Vitest 側の HTTP モックも `msw` ＋ Oxlint ルールで統一する | 自前実装を大幅に削減でき、OpenAPI 駆動とテスト全体の統一感・機械強制を両立できる。既存 `createMockInstagramHandler` の Web `Request -> Response` 境界も維持しやすい | 2 段階に分けた導入・移行作業が必要（Step 1 / Step 2）                                          |

### 2.2 内部 BFF テストにおける Zod 検証と OpenAPI 検証の扱い

内部 BFF は Zod v4 スキーマを API 入出力スキーマの定義元としており、`zod-openapi` によって OpenAPI 3.1 JSON（`scripts/openapi/bff-document.ts`）を生成している。この前提で、BFF テスト時の検証方針を比較した。

| 案                       | 概要                                                                                                                                                                    | メリット                                                                                                                                                                                  | デメリット                                                                                                                              |
| :----------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| **案 A: 分ける（採用）** | 実行時入出力・ドメイン検証は **Zod v4**、BFF 結合テストでは生成済み OpenAPI 3.1 JSON に対する実 HTTP レスポンス JSON の OpenAPI 仕様準拠チェックも **`ajv`** で実施する | `zod-openapi` の変換バグ・`.meta()` 漏れ・型表現のズレを実 HTTP レスポンスで検知できる。外部 Meta API 用に入れる `ajv` を再利用できるため追加依存ゼロ。将来の外部公開・コード生成にも強い | テストコード上に Zod と `ajv` の両方の関心事が現れる。`superRefine` や `transform` のような Zod 固有制約は OpenAPI 側に完全表現できない |
| **案 B: 分けない**       | BFF テストは Zod 直接検証のみとし、OpenAPI は `redocly lint`＋ルート網羅テストに留める                                                                                  | 二重検証がなくなり最もシンプル                                                                                                                                                            | `zod-openapi` の変換結果を実 HTTP レスポンスで突合するセーフティネットが消える                                                          |

---

## 3. 決定 (Decision)

1. **責務を 2 層（OpenAPI 契約検証と HTTP モック差し替え）に分け、`yaml` + `ajv`（+ `ajv-formats`）+ `openapi-backend` + `msw` を採用する。**
2. **内部 BFF においても、実行時／ドメイン検証（Zod v4）と実 HTTP レスポンス JSON の OpenAPI 仕様準拠チェック（`ajv`）を分けて両方実施する（案 A）。**
3. **変更リスクを抑えるため、2 段階の独立した作業単位（PR）で順次実装する。**
   - **Step 1 PR**: 本 ADR（0006）およびドキュメント反映、`scripts/openapi-contract.mjs` の自前実装廃止（`yaml` + `ajv` + `ajv-formats` 化）、`scripts/mock-instagram-server.mjs` の `openapi-backend` ＋ `operationId` ごとの JSDoc 付き関数分離（既存の `createMockInstagramHandler` シグネチャ維持）。
   - **Step 2 PR**: `msw` 導入（Vitest Small: `setupServer`、Medium Browser Mode: `setupWorker`）、テスト全体の `globalThis.fetch = vi.fn(...)` 移行、`scripts/oxlint-plugin-testing.mjs` への直接代入禁止ルール追加。

### 3.1 各ライブラリ・仕組みの役割

| ライブラリ / 仕組み       | 導入段階 | 担当する役割                                                                                                              | 置き換える既存の自前実装                                              |
| :------------------------ | :------: | :------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------- |
| **`yaml`**                |  Step 1  | OpenAPI YAML ファイルを標準仕様どおりにパースする                                                                         | `parseSimpleYaml` / `parseScalar` / `matchKeyValue`                   |
| **`ajv` + `ajv-formats`** |  Step 1  | OpenAPI 3.1 / JSON Schema Draft 2020-12（`uri`, `date-time`, `additionalProperties: false` 等）のランタイム契約検証を担う | `validateOpenApiSchema` / `resolveSchemaRef`                          |
| **`openapi-backend`**     |  Step 1  | OpenAPI YAML に基づくルーティング・必須パラメータ検証・`operationId` → ハンドラ関数ディスパッチを担う                     | `handleMockInstagramRequest` 内の `if (method && pathname)` 分岐      |
| **`msw`**                 |  Step 2  | Vitest（Node / Browser Mode）での HTTP 横取り・テスト別上書き（`server.use` / `worker.use`）を標準化する                  | 23 ファイルの `originalFetch` 退避 ＋ `globalThis.fetch = vi.fn(...)` |
| **Oxlint カスタムルール** |  Step 2  | テストコードでの `globalThis.fetch` 等の直接モックを `pnpm lint` で機械検知・禁止し、MSW 記法へ自動誘導する               | レビュー時の目視指摘                                                  |

### 3.2 BFF とテスト用モック API で「使うこと」「テストすること」

| 区分                                                            | 使用するもの（定義元・ツール）                                                                                    | テスト・検証すること                                                                                                                                                                                                                                                                                                                                  |
| :-------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **内部 BFF API（本番実装）**                                    | Zod v4 スキーマ（`src/lib/**/*.schema.ts`）                                                                       | リクエストの必須チェック・範囲・暦日・日付逆転・排他制約・書記素文字数上限など**ドメイン・実行時検証**、UI フォームとの検証ルール共有                                                                                                                                                                                                                 |
| **内部 BFF API（仕様書・結合テスト）**                          | `zod-openapi`（`scripts/openapi/bff-document.ts`）＋ `@redocly/cli` ＋ `ajv`（+ `ajv-formats`）＋ `msw`（Step 2） | ① 全 BFF ルートの OpenAPI 登録漏れ・`/api/openapi*` 非公開制約（`bff-document.test.ts`）<br>② 仕様書構文妥当性（`pnpm lint:openapi`）<br>③ **実 HTTP レスポンス JSON（正常系・400/401/429/500/502/504 エラー系）が生成済み OpenAPI 3.1 スキーマと一致していること**（`zod-openapi` 変換バグ検知）<br>④ 業務ロジック・認証伝播・境界値（Vitest Small） |
| **外部 Meta API モック（`scripts/mock-instagram-server.mjs`）** | `docs/openapi/instagram-graph-api.openapi.yaml` ＋ `yaml` ＋ `ajv` ＋ `openapi-backend`                           | ① パス・メソッド・必須クエリ（`fields` 等）の YAML 仕様準拠<br>② モック応答ペイロードが `GraphUserProfile` / `GraphMediaListResponse` / `GraphErrorResponse` 等に準拠すること<br>③ OAuth PKCE 検証・トークン交換・`/me` プロフィール・`/me/media` のカーソルページングおよびフィルタ動作                                                              |
| **モック固有ユーティリティ**（`/health`, `/mock-avatar.svg`）   | OpenAPI YAML には**含めない**（モックサーバー前段等で小さく分離）                                                 | 起動確認・E2E アバター画像取得の正常応答（Meta 社契約仕様を汚染しない）                                                                                                                                                                                                                                                                               |
| **Vitest（Small / Medium）の HTTP モック**                      | Step 2 以降 `msw`（`setupServer` / `setupWorker`）＋ Oxlint ルール                                                | 正常系は共通モックハンドラを再利用し、異常系（401 / 429 / 500 / 502 / タイムアウト等）はテスト単位で `server.use` / `worker.use` 上書きして完全分離する。`globalThis.fetch` 等の直接モックは `pnpm lint` で禁止                                                                                                                                       |
| **Playwright E2E（Large）**                                     | `mock-instagram-server.mjs`（HTTP 起動）＋ Custom Fixture `page.route()`                                          | OAuth ログイン〜Route Handler〜外部 Graph API モックまで一気通貫で検証。異常系・ローディング待機のみテスト単位で `page.route()` を利用                                                                                                                                                                                                                |

---

## 4. 影響・トレードオフ・注意事項 (Consequences)

1. **OpenAPI 3.1 方言への対応**: `docs/openapi/instagram-graph-api.openapi.yaml` および BFF 生成仕様はいずれも `openapi: "3.1.0"` のため、`ajv/dist/2020`（JSON Schema Draft 2020-12）と `ajv-formats` を使用する。
2. **既存 BFF 結合テストの維持**: `assertValidOpenApiSchema` のインターフェースを維持したまま内部実装を `ajv` へ差し替えるため、既存の `app/api/*/route.test.ts`（5 ファイル）の変更コストを抑えられる。
3. **仕様外ルートの分離**: `/health` と `/mock-avatar.svg` は `docs/openapi/instagram-graph-api.openapi.yaml` に混入させず、モックサーバー側で明確に分離する。
4. **本番バンドル非影響**: `yaml` / `ajv` / `ajv-formats` / `openapi-backend` / `msw` はすべて `devDependencies` に閉じる。Vitest Browser Mode 用の `mockServiceWorker.js` は `test-fakes/msw/public/` へ配置し、`vitest.config.ts` の `medium` プロジェクト専用 `publicDir` で配信することで本番コンテナ配信（`/app/public`）から除外している。
5. **機械強制と Agent-SOP**: テストコードでの `globalThis.fetch` 等の直接モックは `scripts/oxlint-plugin-testing.mjs` の `testing/no-global-fetch-mock` で禁止し、`.agent/skills/vitest-test-authoring/SKILL.md` 等を実態と同期させている。
