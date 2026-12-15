# 完了前検証ゲート SOP

## Overview

変更を完了とする前に必ず実行する **`pnpm verify` チェックリスト** と、**UI・ユーザーフロー変更時の Playwright E2E テスト追加／更新判断基準** を定義します。

## Steps

### 1. `pnpm verify` の実行チェックリスト

リポジトリルートで `pnpm verify`（`pnpm clean && pnpm verify:no_clean`、内訳: `pnpm clean && pnpm lint && pnpm check && pnpm build && pnpm test && pnpm docker:build`）を実行し、以下をすべて満たすこと（MUST）。`pnpm dev` 起動中に `.next` を残して途中確認したい場合は `pnpm verify:no_clean` を利用できるが、完了前は必ず `pnpm verify` を実行する。

- `pnpm clean` により `.next` / `.next-e2e` の既存キャッシュが削除された状態からクリーン検証されること。
- `pnpm lint`（`lint:code` / `lint:md` / `lint:openapi`）がエラー 0 件であり、変更対象ファイルにおいて新規の lint 警告が 0 件であること（`lint:md` / `lint:openapi` は警告・エラー 0 件）。
- `pnpm check`（`format:check` / `typecheck` / `check:mermaid`）がエラー 0 件であること。
- `pnpm build` がエラー 0 件で完了すること。
- `pnpm test`（`test:small` / `test:medium` / `test:large` Playwright E2E）が全件パスし、実ブラウザ上でランタイムエラーや `stale` キャッシュ問題がないこと。
- `pnpm docker:build`（本番 `Dockerfile` ビルド検証）がエラー 0 件で完了すること。
  - AI エージェント実行シェルでサンドボックス制約またはプロキシ起因の `x509: “auth.docker.io” certificate is not trusted` が発生した場合は、検証を回避せずホストの通常ターミナルから `pnpm verify`（または `pnpm docker:build`）を実行して通過を確認すること（Issue #220）。
- ルール無効化コメントや `test.skip` / `test.only` で検証を回避していないこと。
- 実行後の `git status` に意図しない差分や未追跡ファイルが残っていないこと。

### 2. UI・ユーザーフロー変更時の Playwright E2E テスト追加／更新判断

- **追加・更新が必須（MUST）**:
  - 新規画面・新規ステップ・主要ユーザー導線の追加
  - 認証・BFF API 連携・状態遷移・バリデーション挙動の変更
  - 既存 E2E が前提とするラベル・表示条件・操作手順の変更
  - 実ブラウザ描画やクライアント実行時エラーに起因する不具合修正（再発防止テスト）
- **Vitest（Small / Medium）＋既存 E2E 全件通過で十分な目安**:
  - 振る舞いを変えない純粋な見た目・余白・配色の微調整
  - 内部リファクタリング・型整理・ドキュメントのみの変更
  - 単一コンポーネント内の細かい境界値やキーボード操作（`*.test.tsx` / `*.browser.test.tsx` で検証）
- E2E を追加・更新する場合は、`playwright-e2e-authoring` SOP に従って実装し、`playwright-e2e-self-review` SOP でセルフレビューした上で再度 `pnpm verify` を通すこと（MUST）。
