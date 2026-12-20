# Repository Agent Guidelines (`AGENTS.md`)

このリポジトリで作業するすべての AI エージェントは、変更の完了前に以下の検証ゲートおよび領域別ルール・Agent-SOP スキルを必ず遵守してください。

## 1. 完了前検証ゲート（MUST）

コード・UI・API・設定・ドキュメントを変更した際は、完了報告の前に必ず **[完了前検証ゲート SOP (`.agent/skills/verification-gate/SKILL.md`)](.agent/skills/verification-gate/SKILL.md)** に従い、以下を実施してください。

1. リポジトリルートで `pnpm verify` を実行し、全ステップをエラー 0 件で通過させ、変更対象ファイルにおいて新規の lint 警告が 0 件であること（`lint:md` / `lint:openapi` は警告・エラー 0 件）を確認すること。
   - 内訳: `pnpm clean`（`.next` / `.next-e2e` キャッシュ削除） → `pnpm verify:no_clean`（`pnpm lint`［`lint:code` + `lint:md` + `lint:openapi`］ → `pnpm check`［`format:check` + `typecheck` + `check:mermaid`］ → `pnpm build` → `pnpm test`［`test:small` + `test:medium` + `test:large` Playwright E2E］ → `pnpm docker:build`［本番 `Dockerfile` ビルド検証］）
   - Playwright E2E は `NEXT_DIST_DIR=".next-e2e"` で起動します。`pnpm dev`（`.next`）を起動したままキャッシュ削除なしで途中確認したい場合は `pnpm verify:no_clean` を使用できます（完了報告前および `.husky/pre-push` では常にフル `pnpm verify` を実行）。
   - `.husky/pre-push` により、`git push` 前にも `pnpm verify` が自動強制されます。
   - **AI エージェント実行環境における `pnpm docker:build` / `git push` の制約（Issue #220）**: 標準サンドボックス（`~/.docker` や Colima ソケットへアクセス不可）では `pnpm docker:build` が実行できないため権限昇格またはホスト通常ターミナルでの実行が必要です。また、エージェントシェルへローカルプロキシ＋動的 CA（`SSL_CERT_FILE`）が注入される環境では macOS 版 `docker-buildx` の証明書検証干渉により `auth.docker.io` の `x509` エラーで失敗する場合があります（上流修正待ち）。その場合は `--no-verify` 等で検証を回避せず、ホストの通常ターミナルから `pnpm verify`（または `pnpm docker:build` / `git push`）を実行して通過を確認してください。
2. UI やユーザーフローを変更した場合は、同 SOP の判断基準に従い Playwright E2E テストの追加・更新要否を判定し、必要な場合は E2E テストを更新した上で再度 `pnpm verify` を通過させること。

## 2. 領域別ルール・Agent-SOP リファレンス

変更対象に応じて、該当する指示ファイル（`.github/instructions/`）および Agent-SOP スキル（`.agent/skills/`）を必ず事前に確認してください。

| 対象領域                                        | 指示ファイル / ディレクトリルール                                                                                                                                   | Agent-SOP スキル                                                                                                                                                                                                |
| :---------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 完了前検証・E2E 追加判断（全変更共通）          | 本ファイル（`AGENTS.md`） / [`.github/copilot-instructions.md`](.github/copilot-instructions.md)                                                                    | [`.agent/skills/verification-gate/SKILL.md`](.agent/skills/verification-gate/SKILL.md)                                                                                                                          |
| UI コンポーネント (`components/` / `features/`) | [`.github/instructions/atomic-design.instructions.md`](.github/instructions/atomic-design.instructions.md) / [`src/components/AGENTS.md`](src/components/AGENTS.md) | [`.agent/skills/atomic-design-components/SKILL.md`](.agent/skills/atomic-design-components/SKILL.md)                                                                                                            |
| BFF API / スキーマ / クライアント               | [`.github/instructions/api-bff.instructions.md`](.github/instructions/api-bff.instructions.md)                                                                      | [`.agent/skills/bff-api-architecture/SKILL.md`](.agent/skills/bff-api-architecture/SKILL.md)                                                                                                                    |
| 単体・結合テスト (Vitest)                       | [`.github/instructions/testing.instructions.md`](.github/instructions/testing.instructions.md)                                                                      | [`.agent/skills/vitest-test-authoring/SKILL.md`](.agent/skills/vitest-test-authoring/SKILL.md)                                                                                                                  |
| Playwright E2E テスト (`e2e/`)                  | [`.github/instructions/playwright.instructions.md`](.github/instructions/playwright.instructions.md) / [`e2e/AGENTS.md`](e2e/AGENTS.md)                             | [`.agent/skills/playwright-e2e-authoring/SKILL.md`](.agent/skills/playwright-e2e-authoring/SKILL.md) / [`.agent/skills/playwright-e2e-self-review/SKILL.md`](.agent/skills/playwright-e2e-self-review/SKILL.md) |
| ドキュメント・TSDoc / JSDoc                     | [`.github/instructions/documentation.instructions.md`](.github/instructions/documentation.instructions.md)                                                          | —（[`docs/documentation-policy.md`](docs/documentation-policy.md) 参照）                                                                                                                                        |
| Next.js バージョン固有ルール                    | [`AGENTS.md`](AGENTS.md)                                                                                                                                            | —                                                                                                                                                                                                               |

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
