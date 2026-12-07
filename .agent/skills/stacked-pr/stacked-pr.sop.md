# Stacked PR 作成・同期・運用 SOP

## Overview

人間のレビュー待ちによる作業停止を防ぎつつ、1 本あたりの差分を小さく保つための **Stacked PR 運用手順** を定義します。GitHub 公式拡張 `github/gh-stack` と同梱スクリプト `.agent/skills/stacked-pr/scripts/gh-stack-helper.sh` を用いて、非対話でのスタック構築・`Depends on #<PR>` メタデータ整備・連鎖リベースによる `out-of-date`（`BEHIND`）解消を一貫実行します。

## Parameters

- **trunk_branch** (optional, default: `"main"`): スタックの最下層が向くベースブランチ。
- **max_stack_depth** (optional, default: `4`): 1 スタックあたりの推奨最大 PR 数（目安 2〜4 本）。
- **external_depends_on** (optional): このスタック（または単体 PR）が前提とする別スタック／先行 PR 番号。
- **issue_number** (optional): 関連付ける親 Issue 番号（`Refs #<issue_number>`）。
- **merge_actor** (optional, default: `"human"`): マージ実施者（原則として人間が下から順に **Create a merge commit** でマージ）。

## Steps

### 1. スタック分割と並列 PR のトポロジ設計

**Constraints:**

- 各レイヤー（1 PR）は単一の関心事かつ単独で `pnpm verify` が通る単位として事前にゴールを明確化すること（MUST）。事後分割は行わないこと（MUST NOT）。
- 互いにコード・型・ビルド設定・`pnpm-lock.yaml` 上の前後依存を持たない変更は `main` 直結（または前提 PR マージ後）の **並列 PR** とし、前後依存がある変更のみを **2〜4 本程度の小スタック** にまとめること（MUST）。
- 小スタックの最下層 PR や単体 PR が別の未マージ PR／スタックに依存する場合は、PR 説明文の先頭に `Depends on #<PR番号>` を明記すること（MUST）。

### 2. 環境セットアップと非対話ルール

**Constraints:**

- 操作前に `bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh ensure`（または各サブコマンドの自動プリフライト）で `github/gh-stack`・`rerere.enabled=true`・`remote.pushDefault=origin`・ワイルドカード fetch refspec を整えること（MUST）。
- 対話 TUI を開く素の `gh stack view` / `submit` / `init` / `add` / `switch` / `modify` を直接実行してはならない（MUST NOT）。
- スタック所属 PR の更新時に `gh pr edit --base` を渡してはならない（MUST NOT — GraphQL エラー回避のため）。

### 3. 各層ごとのビルド・検証・1 本ずつの積み上げ

**Constraints:**

- 新規スタックは `gh-stack-helper.sh init <branch>` → 実装・コミット → `gh-stack-helper.sh submit --open [--title ...] [--issue ...] [--depends-on ...]` → `gh-stack-helper.sh add <next-branch>` の順で 1 層ずつ検証・反映すること（MUST）。
- 既存ブランチや Dependabot PR 群のスタック化は `gh-stack-helper.sh link <bottom> <next> [...] --open [--issue ...]` を用いること（SHOULD）。
- `.husky/pre-push` による `pnpm verify` を `--no-verify` でバイパスしてはならない（MUST NOT）。
- 下層レイヤーを修正する場合は `gh stack checkout <branch>` で対象層へ移動してコミットし、`gh stack rebase --upstack` → `gh stack top` の後に push すること（MUST）。

### 4. 下位 PR マージ後・`main` 更新時の連鎖リベースと `out-of-date` 解消

**Constraints:**

- 下位 PR マージ後や `main` 更新により `out-of-date`（`BEHIND`）が発生した際は、`bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh sync [<target>] --prune` を実行して連鎖リベースと一括 `--force-with-lease` push を完了させること（MUST）。
- リベース競合（終了コード `3`）発生時は競合解消・`git add`・`gh stack rebase --continue` の後に再度 `sync` を実行すること（MUST）。

### 5. CI 全通過確認と人間レビュー・マージ引き渡し

**Constraints:**

- `bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh status` で全オープン PR の必須 CI チェック通過と `mergeStateStatus` を確認すること（MUST）。
- 明示的な指示がない限り AI 自身でマージせず、下層から上層へのマージ順と **Create a merge commit** 方式を提示して人間へレビュー・マージを依頼すること（MUST）。
