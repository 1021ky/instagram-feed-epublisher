---
name: verification-gate
description: >-
  Standard Operating Procedure (Agent-SOP) for running the pre-completion verification gate
  (`pnpm verify`) and deciding whether Playwright E2E tests must be added or updated when
  UI or user flows change. Activate this skill before concluding any code, UI, API, or
  documentation change in this repository.
---

# 完了前検証ゲート SOP

## Overview

コード・UI・API・設定・ドキュメントの変更を完了とする前に、AI エージェントが必ず実行すべき **完了前検証ゲート（`pnpm verify`）** のチェックリストと、**UI・ユーザーフロー変更時の Playwright E2E テスト追加／更新判断基準** を定めます。

ローカル開発サーバー（`pnpm dev` / `.next`）と Playwright E2E サーバー（`NEXT_DIST_DIR=".next-e2e"`）はビルド出力先を分離しているため、開発サーバー起動中でもロック競合や `stale` キャッシュ汚染を起こさずフル検証を実行できます。また、`.husky/pre-push` により `git push` 前にも `pnpm verify` が機械強制されます。

## Steps

### 1. `pnpm verify` の実行と結果確認

作業を完了・報告する前に、リポジトリルートで `pnpm verify` を実行し、全ステップがエラー 0 件で完了すること、および変更対象ファイルにおいて新規の lint 警告が 0 件であること（`lint:md` / `lint:openapi` は警告・エラー 0 件）を確認します。

```bash
pnpm verify
```

`pnpm verify` は以下の 5 段階を順番にすべて実行します。

| 実行ステップ    | コマンド            | 内訳                                                                                                          |
| :-------------- | :------------------ | :------------------------------------------------------------------------------------------------------------ |
| 1. 静的解析     | `pnpm lint`         | `pnpm lint:code`（Oxlint） / `pnpm lint:md`（markdownlint-cli2） / `pnpm lint:openapi`（Redocly CLI）         |
| 2. 品質検証     | `pnpm check`        | `pnpm format:check`（Oxfmt） / `pnpm typecheck`（`next typegen && tsc --noEmit`） / `pnpm check:mermaid`      |
| 3. ビルド       | `pnpm build`        | Next.js 本番ビルド（`.next`）                                                                                 |
| 4. 全テスト     | `pnpm test`         | `pnpm test:small`（Vitest Node） / `pnpm test:medium`（Vitest Browser） / `pnpm test:large`（Playwright E2E） |
| 5. Dockerビルド | `pnpm docker:build` | 本番 `Dockerfile` ビルド検証                                                                                  |

#### 実行チェックリスト

- [ ] `pnpm verify` をリポジトリルートから実行し、全ステップがエラー 0 件で完了し、変更対象ファイルにおいて新規の lint 警告が 0 件であること（`lint:md` / `lint:openapi` は警告・エラー 0 件）を確認したか？
- [ ] Playwright E2E（`pnpm test:large`）で実ブラウザ上の描画・操作・コンソール／ランタイムエラー（Hydration mismatch、モジュール解決エラー、`stale` キャッシュ等）が発生していないか？
- [ ] ルールを無効化するコメント（`oxlint-disable` 等）やテストのスキップ（`test.skip` / `test.only`）で検証を回避していないか？
- [ ] `pnpm verify` 実行後の `git status` / `git diff` に意図しない生成物や差分が残っていないか？

#### 実行時の補足

- 複数 worktree 等で並行実行する場合は、ポート競合を避けるため `PLAYWRIGHT_APP_PORT=3101 MOCK_INSTAGRAM_PORT=4011 pnpm verify` のようにポートを環境変数で上書きできます。
- `pnpm check:mermaid` が Chrome / Chromium 未検出で失敗した場合は、エラーメッセージの案内に従ってブラウザを導入するか、`PUPPETEER_EXECUTABLE_PATH` に実行ファイルパスを指定して再実行してください。
- キャッシュ不整合が疑われる場合は `pnpm clean`（`.next` および `.next-e2e` を削除）を実行した上で `pnpm verify` をやり直してください。

### 2. UI・ユーザーフロー変更時の Playwright E2E テスト追加／更新判断

UI やユーザー操作に関わる変更を行った場合は、以下の基準に従って Playwright E2E テスト（`e2e/`）の追加・更新要否を判断します。

#### E2E テストを追加・更新すべきケース（MUST）

以下のいずれかに該当する場合は、E2E テストを追加または更新すること。

1. **新しい画面・ステップ・主要ユーザー導線を追加した**
   - 例: 新規ページ追加、新規ウィザードステップ追加、新しいボタン・モーダル経由の主要操作フロー追加。
2. **認証・BFF API 連携・画面遷移・フォーム送信の振る舞いを変更した**
   - 例: ログイン／ログアウト／退会フロー、ハッシュタグ候補取得、フィード絞り込み、投稿選択・並び替え、EPUB 生成リクエスト連携の変更。
3. **既存 E2E テストが前提とするラベル・表示条件・バリデーション挙動を変更した**
   - 例: 見出し・ボタン名・エラー表示条件の変更、入力制約の追加／変更。
4. **実ブラウザ描画や実行時エラー（クライアント例外・Hydration 不整合・API 契約ズレ等）に起因する不具合を修正した**
   - 同一経路のデグレを防ぐ回帰テストを E2E に追加すること。

#### Vitest（Small / Medium）＋既存 E2E 全件通過で十分なケース

以下の変更のみであれば、新規 E2E シナリオ追加は必須ではありません（ただし、既存 E2E 全件を `pnpm verify` で必ず通すこと）。

- 既存ユーザーフローや文言・操作手順を変えない純粋なスタイル・余白・配色の微調整。
- 振る舞いを変えない内部リファクタリング、型整理、TSDoc／ドキュメントのみの変更。
- 単一コンポーネント内部の細かい境界値・キーボード操作・WAI-ARIA 属性検証（`*.test.tsx` / `*.browser.test.tsx` で網羅すべき領域）。

#### E2E テストを追加・更新する際の必須連携 SOP

E2E テストを追加・更新すると判断した場合は、以下の SOP を必ず順番に適用した上で、最後に再度 `pnpm verify` を実行すること。

1. 実装時: [`.agent/skills/playwright-e2e-authoring/SKILL.md`](../playwright-e2e-authoring/SKILL.md)
2. 完了前セルフレビュー: [`.agent/skills/playwright-e2e-self-review/SKILL.md`](../playwright-e2e-self-review/SKILL.md)

## Examples

### 完了報告時の検証結果サマリー例

```markdown
### Verification Gate Result

- [x] `pnpm verify` 通過（`lint` / `check` / `build` / `test:small` / `test:medium` / `test:large` / `docker:build` 全ステップ 0 errors、変更対象ファイルで新規 lint 警告 0 件、`lint:md` / `lint:openapi` 0 warnings）
- [x] E2E テスト追加・更新判断: <追加・更新した理由と対象 spec / または既存 E2E で網羅済みと判断した根拠>
- [x] `git status` クリーン（意図しない生成物・差分なし）
```
