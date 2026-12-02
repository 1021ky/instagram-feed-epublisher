---
description: "単体テスト・結合テスト・E2Eテストの日本語表記規約およびAgent-SOP遵守ルール"
applyTo: ["webapp/**/*.test.ts", "webapp/**/*.test.tsx", "webapp/e2e/**/*.spec.ts"]
---

# テストコード実装・表記規約（AIエージェント向け指示）

`webapp/` 配下の単体テスト・結合テスト（`*.test.ts`, `*.test.tsx`）および E2E テスト（`*.spec.ts`）を作成または変更する際は、以下のルールを**必ず（MUST）**遵守してください。

## 1. Agent-SOP スキルの必須参照

- **単体テスト・結合テスト（Vitest）**:
  - 実装・修正前に必ず `.agent/skills/vitest-test-authoring/SKILL.md` を読み、手順に従って実装すること。
- **E2E テスト（Playwright）**:
  - 実装・修正前に必ず `.agent/skills/playwright-e2e-authoring/SKILL.md` を読み、完了前に `.agent/skills/playwright-e2e-self-review/SKILL.md` でセルフレビューを実施すること。

## 2. テストケース表記ルール（日本語必須・一時番号禁止）

1. **`describe` も `it` / `test` もすべて日本語で記述すること**:
   - `describe(...)` / `test.describe(...)`、`it(...)` / `test(...)`、`it.each(...)` の説明テンプレートおよびラベルはすべて日本語で記述する。
   - 関数名・API パス・コンポーネント名を添える場合も、主文は日本語の責務・振る舞い名とし、括弧書きで識別子を補う形式とする（例: `describe("Instagram アクセストークン解決 (resolveInstagramAccessToken)", ...)`）。
   - 英語のみのテストスイート名・テストケース名（例: `describe("resolveInstagramAccessToken")`、`it("returns items on success")`）は禁止する。
2. **一時的なテスト番号プレフィックスの禁止**:
   - `UT-*`、`IT-*`、`TC-*`、`E2E-*` などの一時的な採番をコード上のテスト名やコメントに残さないこと。

## 3. パラメータ化テストの義務付け（重複アサート・直列コピペの排除）

入力値（引数、クエリ、ヘッダー、UA、環境変数など）だけが異なり、実行処理やアサート文の構造が同一のテストケースが 2 ケース以上存在する場合は、**必ず `it.each` または `test.each` によるパラメータ化テストとして実装すること（MUST）**。

1. **直列アサートの禁止**:
   - 1 つの `it` / `test` ブロックの中で、異なるパラメータに対する API リクエストや関数実行と `expect` を直列に複数回コピペ実行してはならない。最初の 1 つで失敗した場合に後続の境界値がスキップされ、テスト網羅性が損なわれるためである。
2. **コピペ `it` の禁止**:
   - パラメータ値だけが異なるほぼ同一の `it` ブロックを複数個コピペ作成してはならない。
3. **日本語ラベルの付与**:
   - パラメータ配列の各要素には必ず日本語の識別・意図ラベル（`label` プロパティ等）を含め、テストタイトルに `$label` を展開して仕様書として読めるようにすること。

## 4. 古典派モック方針（Small / Medium 共通・システム境界以外はモックしない）

Small テスト（`*.test.ts`, `*.test.tsx`）および Medium テスト（`*.browser.test.tsx`）のいずれにおいても、**古典派（Classical School）** のテスト方針を原則とします。

1. **モック対象の限定**:
   - モックはシステム境界（`globalThis.fetch`、外部 API クライアント（`graph-client` 等）、外部認証セッション、ブラウザ API 等の外部 I/O）のみに限定すること（MUST）。
2. **内部モジュールの実物利用**:
   - アプリ内部のモジュール・関数・サービス・子コンポーネント同士は原則モックせず、実物を動かして入出力の振る舞いを検証すること（MUST）。
   - 一時ディレクトリ・一時ファイル出力を伴う処理は `node:fs/promises` をモックせず、`mkdtemp(path.join(os.tmpdir(), ...))` と `finally` での `rm` を用いて実ファイルシステム上で検証すること（SHOULD）。
