# Vitest 単体・結合テスト実装 SOP

## Overview

単体テスト・結合テスト（`*.test.ts`, `*.test.tsx`）を新規作成または更新する際の必須手順（Standard Operating Procedure）を定義します。テスト表記言語の統一（`describe` / `it` / `test` すべて日本語）、一時的なテスト番号表記の禁止、因子分析に基づく境界値網羅、およびテスト分離を担保します。

## Steps

### 1. テストケース表記規約（日本語必須・一時番号禁止）

すべてのテストスイート名・テストケース名を、仕様書としてそのまま読める日本語で記述します（英語のみのタイトルや一時採番 `UT-`/`IT-`/`TC-`/`E2E-` は `pnpm lint` で機械検知されます）。

**Constraints:**

- **`describe(...)` も `it(...)` / `test(...)` もすべて日本語で記述すること（MUST）**。
- `it.each(...)` / `test.each(...)` の説明テンプレート（テンプレート文字列自体にも日本語を含めること）およびテーブル内の表示用ラベル（`label` 等）、ならびに Oxlint `RuleTester` のスイート名・各テストケースの `name` プロパティも日本語で記述すること（MUST）。
- 関数名・API エンドポイント・コンポーネント名を併記する場合は、**日本語の責務・振る舞い名を主とし、識別子は括弧書き等で補助する**形式にすること（例: `describe("Instagram アクセストークン解決 (resolveInstagramAccessToken)", ...)`）。
- 1 つの `it` / `test` ブロックには「1 つの論理的な振る舞い」のみを検証させ、テスト手法に関する内部表現（「古典派」「非モック」等）はテスト名やコメントに書かないこと（MUST NOT）。

### 2. 因子分析に基づくテストケース設計とパラメータ化（`it.each` 必須）

実装対象の入力因子・状態遷移・外部依存レスポンスの水準を洗い出し、漏れなくテストケースを構成します。

**Constraints:**

- 正常系だけでなく、境界値（未定義 `undefined`、空文字、空白・記号のみ、0件、上限クランプ、小数・`NaN`・`Infinity`）および異常系（HTTP エラーステータス伝播、非 JSON エラー本文、タイムアウト・リトライ境界）を因子分析で洗い出すこと（MUST）。
- **パラメータ化テストの義務付け（MUST）**:
  - 入力パラメータ（引数、クエリ、ヘッダー、User-Agent 等）だけが異なり、実行処理やアサート文の構造が同一のテストが 2 ケース以上存在する場合は、個別の `it` ブロックをコピペしたり、1 つの `it` 内に複数のアサートを直列に並べたりせず、**必ず `it.each` または `test.each` を用いてパラメータ化テストとして実装すること**。
  - パラメータ間で分岐させて `if` 内に `expect` を置くのではなく、無条件アサートで表現するか、検証構造が異なる場合は独立した `it` へ分割すること（条件付き `expect` や `for` ループ内テスト定義は `pnpm lint` でエラー検知される）。
- **パラメータ化テストの表記規約**:
  - テーブル内の要素には必ず日本語の識別・意図ラベル（`label` プロパティ等）を含め、タイトルテンプレート自体にも日本語を記述しつつ `$label` を展開すること（MUST）。

### 3. テスト分離とプロジェクト固有の実装規約

テスト実行順序や外部ネットワークに依存しない決定論的なテストを実装します。

**Constraints:**

- **古典派モック方針（Small / Medium 共通・MUST）**:
  - モックはシステム境界（HTTP 通信は **MSW**、外部 API クライアント（`graph-client` 等）、外部認証セッション、ブラウザ API 等の外部 I/O）のみに限定すること。
  - HTTP 通信の差し替えは `globalThis.fetch` 等の直接モックを使用せず（`pnpm lint` の `testing/no-global-fetch-mock` で禁止）、Small は `mswServer.use(...)`、Medium は `mswWorker.use(...)` を使用すること（MUST）。
  - アプリ内部のモジュール・関数・サービス・子コンポーネント同士はモックせず実物を動かして振る舞いを検証し、リファクタリング耐性を担保すること。
  - 一時ファイル出力を伴う処理（EPUB 生成・表紙画像生成等）の検証では `node:fs/promises` / `fs/promises` をモックせず（`pnpm lint` で禁止）、`mkdtemp(path.join(os.tmpdir(), ...))` と `finally` での `rm(..., { recursive: true, force: true })` を用いて実ファイルシステム上で検証すること。
- トップレベル `vi.mock(...)` と `afterEach(() => vi.restoreAllMocks())` を併用する場合は、`beforeEach` 内でモックのデフォルト戻り値を毎回明示的に設定し、2件目以降のテストで `undefined` になる順序依存を防ぐこと（MUST）。
- `process.env` を書き換えるテストでは、元の値を退避し `afterEach` で確実に復元すること（MUST）。
- React コンポーネントは Small テスト（`*.test.tsx` / `renderToStaticMarkup`）と Medium テスト（`*.browser.test.tsx` / Vitest Browser Mode）を使い分け、BFF・認証を含む主要導線は Playwright E2E で検証すること（SHOULD）。
- Route Handler 等の結合テストで OpenAPI 定義対象エンドポイントを扱う場合は、`scripts/openapi-contract.mjs`（`yaml` + `ajv/dist/2020` + `ajv-formats`）の `assertValidOpenApiSchema` で実 HTTP レスポンス JSON の OpenAPI 仕様準拠チェックもあわせて実施すること（SHOULD）。

### 4. 品質ゲート実行とセルフレビュー

完了前に機械検証ゲートを実行し、機械検知できない設計品質をセルフレビューします。

**Constraints:**

- テスト品質（`.only` / `.skip`、条件付き `expect`、重複タイトル、フック／`expect` 配置・構文、コメントアウト済みテスト、`for` ループ内テスト定義）、テスト表記（日本語タイトル必須・一時採番禁止）、`node:fs/promises` モック禁止、`globalThis.fetch` 等の直接モック禁止（`testing/no-global-fetch-mock`）、および未使用 `oxlint-disable` 残存は `pnpm lint`（設定正本: `.oxlintrc.json`）で機械検証される。
- `pnpm test`、`pnpm lint`、`pnpm format:check`、`pnpm typecheck`（完了前は `pnpm verify`）を実行し、エラー・新規警告 0 件で通過することを確認すること（MUST）。
- セルフレビューでは機械検知できない観点（境界値の網羅、直列アサート・コピペ `it` の排除、内部モジュール非モック、1 テスト 1 責務、`RuleTester` ケース名やコメントの日本語統一・一時採番残存なし）を確認すること（MUST）。
