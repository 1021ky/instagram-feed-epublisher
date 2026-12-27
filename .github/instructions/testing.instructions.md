---
description: "単体テスト・結合テスト・E2Eテストの日本語表記規約およびAgent-SOP遵守ルール"
applyTo: ["**/*.test.ts", "**/*.test.tsx", "e2e/**/*.spec.ts"]
---

# テストコード実装・表記規約（AIエージェント向け指示）

アプリケーションの単体テスト・結合テスト（`*.test.ts`, `*.test.tsx`）および E2E テスト（`*.spec.ts`）を作成または変更する際は、以下のルールを**必ず（MUST）**遵守してください。

## 1. Agent-SOP スキルの必須参照

- **単体テスト・結合テスト（Vitest）**:
  - 実装・修正前に必ず `.agent/skills/vitest-test-authoring/SKILL.md` を読み、手順に従って実装すること。
- **E2E テスト（Playwright）**:
  - 実装・修正前に必ず `.agent/skills/playwright-e2e-authoring/SKILL.md` を読み、完了前に `.agent/skills/playwright-e2e-self-review/SKILL.md` でセルフレビューを実施すること。

## 2. テストケース表記ルール（日本語必須・一時番号禁止）

1. **`describe` も `it` / `test` もすべて日本語で記述すること**:
   - `describe(...)` / `test.describe(...)`、`it(...)` / `test(...)`、`it.each(...)` の説明テンプレートおよびラベルはすべて日本語で記述する。
   - 関数名・API パス・コンポーネント名を添える場合も、主文は日本語の責務・振る舞い名とし、括弧書きで識別子を補う形式とする（例: `describe("Instagram アクセストークン解決 (resolveInstagramAccessToken)", ...)`）。
   - 英語のみのテストスイート名・テストケース名および一時的な管理番号プレフィックス（`UT-`、`IT-`、`TC-`、`E2E-`）は禁止する。

## 3. パラメータ化テストの義務付け（重複アサート・直列コピペの排除）

入力値（引数、クエリ、ヘッダー、UA、環境変数など）だけが異なり、実行処理やアサート文の構造が同一のテストケースが 2 ケース以上存在する場合は、**必ず `it.each` または `test.each` によるパラメータ化テストとして実装すること（MUST）**。

1. **直列アサート・コピペ `it`・`for` ループ内テスト定義の禁止**:
   - 1 つの `it` / `test` 内で異なる入力に対するアサートを直列に繰り返したり、ほぼ同一の `it` をコピペしたり、`for` ループ内で `it` を定義してはならない。ケースごとに独立実行させ、最初の失敗で後続の境界値がスキップされるのを防ぐ。
2. **日本語ラベルの付与**:
   - パラメータ配列の各要素には必ず日本語の識別・意図ラベル（`label` プロパティ等）を含め、タイトルテンプレート自体にも日本語を記述しつつ `$label` を展開して仕様書として読めるようにすること。

## 4. 古典派モック方針（Small / Medium 共通・システム境界以外はモックしない）

Small テスト（`*.test.ts`, `*.test.tsx`）および Medium テスト（`*.browser.test.tsx`）のいずれにおいても、**古典派（Classical School）** のテスト方針を原則とします。

1. **モック対象の限定**:
   - モックはシステム境界（HTTP 通信は **MSW**、外部 API クライアント（`graph-client` 等）、外部認証セッション、ブラウザ API 等の外部 I/O）のみに限定すること（MUST）。
   - HTTP 通信のモックは `globalThis.fetch` 等の直接代入・`vi.stubGlobal("fetch", ...)`・`Object.defineProperty(..., "fetch", ...)`・`vi.spyOn(globalThis, "fetch")` を禁止し、Small は `mswServer.use(...)`、Medium（Browser Mode）は `mswWorker.use(...)` を使用すること（MUST）。
2. **内部モジュール・実ファイルシステムの利用**:
   - アプリ内部のモジュール・関数・サービス・子コンポーネント同士は原則モックせず、実物を動かして入出力の振る舞いを検証すること（MUST）。
   - 一時ディレクトリ・一時ファイル出力を伴う処理は `node:fs/promises` / `fs/promises` をモックせず、`mkdtemp(path.join(os.tmpdir(), ...))` と `finally` での `rm` を用いて実ファイルシステム上で検証すること（MUST）。

## 5. 静的解析による機械検証

`.only` / `.skip` 残存、条件付き `expect`、重複タイトル、フック／アサーション配置・構文、コメントアウト済みテスト、`for` ループ内テスト定義、英語のみのテストタイトル、一時採番プレフィックス、`node:fs/promises` / `fs/promises` モック、`globalThis.fetch` 等の直接モック（`testing/no-global-fetch-mock`）、および未使用 `oxlint-disable` は、`pnpm lint`（設定定義: `.oxlintrc.json`）により機械検証されます。レビュー・セルフレビューでは、機械検知できない仕様網羅性・直列アサート排除・内部モジュール非モックなどの設計品質に集中してください。

## 6. Oxlint 設定・自作プラグインの検証方針（`oxlint 設定テスト`）

1. **`oxlint 設定テスト` はリポジトリに置かない**:
   - `.oxlintrc.json` の組み込みルール・外部プラグイン設定が期待どおり発火するかを一時ファイルと `oxlint` CLI で確かめる検証を、本プロジェクトでは **`oxlint 設定テスト`** と呼ぶ。
   - `oxlint 設定テスト` は設定の追加・変更時に使い捨てのスクリプト等で実施し、確認した事実・手順を PR 本文へ記載する。スクリプトや一時ファイルはリポジトリへ残さず、CI でも実行しない。
   - 設定の目的（何のためのルールか）と例外を許容する理由（なぜ許容するか）は、ルール定義の言い換えや移行経緯ではなく簡潔な意図として `.oxlintrc.json` のコメントに明記する。
2. **自作 JS プラグインは単体テストで担保する**:
   - `scripts/oxlint-plugin-*.mjs` の自作ルールは、`oxlint/plugins-dev` の `RuleTester` による単体テスト（`scripts/oxlint-plugin-*.test.ts`）を維持・追加し、`pnpm test:small` で実行する。
