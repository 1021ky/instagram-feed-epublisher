# Webapp設計ドキュメント

## 1. 目的・背景

- Instagramの投稿を取得し、EPUBとしてまとめてダウンロードできるWeb UIを提供する。
- 認証はInstagram Login（Instagram API with Instagram Login）を使用し、同一オリジンでAPIとUIを運用する。

## 2. プロダクトのポリシー

本アプリは、以下の製品哲学およびポリシーに基づいて設計・実装されています。詳細な UI/UX 設計方針やレイアウト規約については、[UI/UX 設計ガイドライン](ui-ux-guidelines.md) を参照してください。

1. **作品・記録そのものの価値（プラットフォーム数値の非掲載）**:
   本アプリが出力する電子書籍（EPUB）の価値は、**「著者がInstagramに投稿した表現・記録そのもの（写真やキャプション文章）」** にあります。
   Instagramのプラットフォームの仕組みによって外的に付与された数値情報（いいね数、インプレッション数、フォロワー数など）は、著者の創作や記録という本本来の価値とは異なるため、**生成されるEPUB書籍には一切含めません（出力しない）**。
   ※Web UIの一覧表示において、ユーザーが投稿を選定・確認するための参考情報として表示することは許容しますが、電子書籍への書き出し対象からは厳密に除外します。

2. **「書籍を作り込むツールを目指さない」ポリシー**:
   本アプリの核は、「Instagramの投稿から、迷わず・素早く・シンプルな電子書籍にして手軽に楽しんでもらうこと」です。
   カラーコードの自由指定、複雑なレイアウト変更、独自カスタムページの無制限な追加、画像補正などはあえて提供しません。細かい装丁や組版を行いたい場合は、他の EPUB 専門編集ツールに委ねる役割分担とします。

3. **投稿内容の非加工・非改変ポリシー**:
   アプリ内で投稿の写真加工（切り抜きやフィルタ適用）やテキストの直接編集は行いません。修正したい場合は元の Instagram 投稿側を編集してもらう思想とし、アプリ内では「本に入れる投稿や写真の選定」に集中させます。

## 3. 要件

### 3.1 機能要件

- Instagramログイン（OAuth）
- 自分の投稿（メディア）の取得
- フィルタ（ハッシュタグ/期間/件数）
- EPUB生成とダウンロード
- ログアウト

### 3.2 非機能要件

- 同一オリジンでUI/APIを提供すること
- HTTPS必須（Meta側の要件に対応）
- ローカル開発でもHTTPSで検証可能
- 最小限の依存で運用を簡潔化

### 3.3 外部サービス要件

- Instagram Login（Instagram API with Instagram Login）
- Instagram Graph API（ユーザー/メディア取得）

## 4. 機能一覧

### 4.1 Web UI

- ログイン/ログアウト
- フィルタ入力（直近投稿からのハッシュタグ自動補完 `<datalist>`・クイック選択チップ対応）
- フィード取得
- 投稿確認・選択（キーワード検索・一括選択/解除・並び順切替・各ページタイトルの一括テンプレート設定）
- EPUB生成

### 4.2 API

- `/api/auth/*` 認証フロー
- `/api/instagram/hashtags` 直近投稿からのハッシュタグ候補集計・取得
- `/api/instagram/media` メディア取得
- `/api/epub` EPUB生成（デモ用: `/api/epub/demo`）

### 4.3 出力仕様

- Apple Books / Google Play Books / Amazon KDP の 3 ストア準拠の **EPUB 3 固定レイアウト（ポップアップなし・基準キャンバス `1200×1920` / 縦横比 1.6:1・左綴じ `ltr`・横向き見開き `rendition:spread=landscape`）** で出力（詳細は [ADR-0005](../adr/0005-fixed-layout-epub3-photo-book-architecture.md) 参照）
- EPUB にタイトル/著者/連絡先/Instagram URL を埋め込み、表紙画像はテーマ選択（`1600×2560`・1.6:1・sRGB JPEG・白/アイボリー背景テーマ時は KDP 推奨の淡灰色枠線付き）または 1 枚絵のカスタム表紙画像（`1:1.6` 厳密・`1400×2240`〜`3200×5120px`・JPEG/PNG/WebP・5MB 以下をブラウザ `<canvas>` で `1600×2560` JPEG 正規化＆サーバー `sharp` 再検証）で生成
- 任意の「まえがき・あとがき・著者紹介」（各書記素 400 文字以内・自動ページ分割・裏表紙なし）に対応し、著者紹介文入力時のみ `/me` の `profile_picture_url`（デモ時は同梱アバター）を取得して巻末に配置
- `Noto Sans JP`（Regular / Bold）の WOFF2 を表紙画像とキャプション幅計測に使い、EPUBには収録テキストから動的サブセット化した TTF を埋め込む。サブセット生成失敗時は全グリフ TTF へ変換し、実行コンテナから原本 TTF を除いてライブテキストと軽量化を両立
- 写真ページとキャプションページを分離（見開きで「左: 写真 / 右: タイトル＋キャプション＋元投稿リンク」、カルーセル投稿は写真 1〜N ページに続いてキャプションページを配置）。長文キャプション（最大 2,200 文字）は安全マージン付きで自動ページ分割し欠損・溢れを防止
- 目次（`toc.xhtml` `properties="nav"`・`toc.ncx`）は見出し `'目次'` を使用して `<manifest>` へ登録（`<spine>` からは除外し 200 件でも溢れない構成）。各投稿の先頭写真ページのみ 1 ポスト 1 項目で目次登録し、テンプレート（既定: `Post {N}: {YYYY/MM/DD}`、ユーザータイムゾーン変換対応）で統一出力
- 本文画像は長辺上限 `1600px`（拡大なし）・JPEG 品質 `85`・sRGB で最適化し、投稿タイトルに基づく意味のある `alt` 属性を付与
- 生成後にブラウザでダウンロード

## 5. 設計

### 5.1 全体構成

- Next.js App Router単体運用
- Better Auth + Instagram Login
- APIはNextのRoute Handlerで提供

### 5.2 データフロー

- ログイン → OAuthコールバック → 長期トークン取得
- `/me` でユーザーID取得 → `/<IG_ID>/media` で投稿取得
- 取得データをフィルタ → EPUB生成

### 5.3 モジュール構成

- 認証・セッション管理（公開口: `src/lib/auth/index.ts`, `index.server.ts`）: `src/lib/auth/better-auth.ts`、`src/lib/auth/session-service.ts`、`src/lib/auth/account-deletion-service.ts`
- Instagram 連携・集計（公開口: `src/lib/instagram/index.ts`, `index.server.ts`）: `src/lib/instagram/media-feed-service.ts`、`src/lib/instagram/hashtag-service.ts`、内部通信基盤 `src/lib/instagram/internal/`（`meta-api-client.ts`, `graph-client.ts`, `media-fetcher.ts`）
- EPUB 生成・組版（公開口: `src/lib/epub/index.ts`, `index.server.ts`）: `src/lib/epub/epub-generation-service.ts`（引数渡し DI）、`src/lib/epub/composition.ts`（通常・デモ別の具象依存配線）、`src/lib/epub/chapter-title.ts`、内部組版基盤 `src/lib/epub/internal/`（`epub-builder.ts`, `epub-material-preparer.ts`, `chapter-preparer.ts`, `page-layout.ts`, `caption-paginator.ts`, `editorial-paginator.ts`, `font-subsetter.ts`, `media-downloader.ts`, `cover-renderer.tsx`, `template-renderer.tsx`, `jsx-renderer.ts`）、レイアウト定義 `book_layout/`（`layout.css`, `templates/{content.opf.ejs,toc.xhtml.ejs,toc.ncx.ejs}`）およびライブラリパッチ `patches/@lesjoursfr__html-to-epub@6.2.3.patch`
- 汎用内部基盤・フォーマット・HTTP 契約: `src/lib/internal/concurrency.ts`、`src/lib/format/`（`date.ts`, `sort.ts`, `index.ts`）、`src/lib/http/`（`index.ts`, `index.server.ts`）
- クライアント API ラッパー: `src/lib/client/api-client.ts`、`src/lib/client/instagram.ts`、`src/lib/client/epub.ts`、`src/lib/client/user.ts`
- ロギング基盤: サーバー側 `src/lib/logger.ts`（LogTape + Winston、本番 Cloud Logging 1 行 JSON 出力・`LOG_LEVEL=silent` 抑止）、クライアント側 `src/lib/client/logger.ts`（LogTape + `getConsoleSink`、ブラウザ安全・本番既定 `warn`・`NEXT_PUBLIC_LOG_LEVEL` 制御）
- UI: `app/page.tsx`、`src/features/feed/`、`src/features/feed-filter/`、`src/features/epub-export/`

## 6. 設計の経緯

- Vite SPA構成は同一オリジン要件と相性が悪く、Next単体構成へ移行。
- Instagram Basic Display API終了により、Instagram Loginに切替。
- ローカルHTTPSをmkcertで用意し、MetaのHTTPS必須要件に対応。

## 7. つまずいた点と対策

### 7.1 OAuthリダイレクトURI

- Better Auth 1.7でGeneric OAuthが標準social providerフローへ統合され、コールバックは `/api/auth/callback/instagram` になった。
- 対策: クライアントログインを`signIn.social`へ移行し、MetaのリダイレクトURIに同じURLを登録する。
- PKCEは有効のままとし、カスタムトークン交換でBetter Authから渡される`code_verifier`をInstagramへ転送する。

### 7.2 HTTPS

- Meta側でHTTPS必須。
- 対策: mkcertでローカル証明書を発行し、HTTPS devスクリプトを追加。

### 7.3 Better Authユーザー情報

- Instagram Loginはemailを返さないため `email_is_missing`。
- 対策: `getUserInfo` で `id`/`name` を返し、疑似メールを生成。

### 7.4 callbackURLのフラグメント

- `/#filters` はOAuthで無効。
- 対策: `/?scroll=filters` などクエリで遷移。

## 8. 運用・テスト

### 8.1 起動

- HTTP: `pnpm dev`
- HTTPS: `pnpm dev:https`

### 8.2 環境変数

- `BETTER_AUTH_URL` はHTTPSを指定
- `INSTAGRAM_CLIENT_ID` / `INSTAGRAM_CLIENT_SECRET`
- `LOG_LEVEL`（任意・サーバー側ログレベル、`silent` 指定で E2E 等の出力を抑止） / `NEXT_PUBLIC_LOG_LEVEL`（任意・ブラウザ側ログレベル、本番既定 `warn`）

### 8.3 テスト

- 単体・結合・OpenAPI 契約テスト: `pnpm test`
- E2E テスト（OpenAPI モックサーバー連携）: `pnpm e2etest`

### 8.4 トラブルシュート

- OAuthエラーはリダイレクトURI/アプリIDの一致を最優先で確認
- `user_info_is_missing` は `getUserInfo` の実装を確認
- `email_is_missing` は疑似メール付与で回避

## 9. 本番インフラ構成決定の経緯

### 9.1 採用構成

- **基盤**: **Google Cloud Run**（単体コンテナ構成、東京リージョン `asia-northeast1`）
- **ドメイン**: 独自ドメイン `ksanchu.page`（Cloudflare にて取得・DNS管理済み。Cloudflare 経由で Cloud Run に接続し、SSL/TLS、DDoS防御、静的アセットのCDNキャッシュを併用）
- **シークレット管理**: **Google Cloud Secret Manager**（機密環境変数を安全にマウント）
- **CI/CD**: GitHub Actions（Workload Identity Federation によるキーレス連携で、`main` マージ時に即時自動デプロイ）

### 9.2 検討した選択肢と却下理由

1. **Vercel（Hobby無料枠）**:
   - **却下理由**: 実行時間上限（10秒）およびレスポンスボディ上限（4.5MB）が厳格すぎるため。複数投稿の画像取得・EPUB生成（数十MB以上）で確実にタイムアウトおよび転送エラーが発生する。また無料枠は商用利用禁止のため将来の有料化規約に抵触する。
2. **Compute Engine（GCE）での自前 Docker 運用**:
   - **却下理由**: 無料枠・低スペックマシン（`e2-micro`: メモリ1GB）では OOM（メモリ枯渇）によるプロセス突然死リスクが高い。また障害検知・自動復旧・OS保守・IPv4アドレス課金・バックアップスクリプト作成など、運用保守負荷が高すぎるため却下。
3. **静的配信 ＋ Cloud Run ＋ Cloud SQL / RDS**:
   - **却下理由**: フルマネージド RDB はアクセスゼロでも月額約1,500円〜1万円以上の固定費が発生する。初期の小規模・低コスト運用（月500円以下目標）に反するため過剰投資と判断。
4. **Cloud Run ＋ Pub/Sub / Cloud Tasks（非同期 Worker 構成）**:
   - **評価**: 500フィード（1500枚以上の高画質画像）を安定処理するための「将来の理想形」だが、初期公開にはコンポーネント数・UI実装が過剰（YAGNI の原則）。

### 9.3 Cloud Run 採用の決め手

- **完全従量課金 / 無料枠**: 最小インスタンス 0（ゼロスケール）により、アクセスがない間の稼働コストは完全 0 円。
- **長時間の処理耐性**: タイムアウトを最大60分まで設定可能、レスポンスサイズも32MB（ストリーミングなら無制限）と、EPUB生成処理に最適。
- **GCP 内完結 & 堅牢な CI/CD**: Secret Manager による機密情報保護、Workload Identity による安全な自動デプロイが容易。
- **Cloudflare との親和性**: DNS 設定およびプロキシ（CDN）との組み合わせが容易で、静的キャッシュにより Cloud Run の負荷をさらに抑制可能。

### 9.4 将来インフラを変更・拡張する際の考慮事項

- **500フィード（大量画像）対応時**: 同期 HTTP リクエストではブラウザ切断や Instagram API レート制限のリスクがあるため、**「Cloud Tasks ＋ Cloud Run Job ＋ Cloud Storage (GCS) による非同期ジョブ化」** へ移行すること。

---

## 10. DB・セッション管理構成決定の経緯

### 10.1 採用構成

- **構成**: **Better Auth ステートレス（DBレス・暗号化 Cookie）構成**
- **保存方式**: サーバー側に一切 DB を持たず、Instagram の長期アクセストークンおよびユーザーセッションを、サーバー秘密鍵（`BETTER_AUTH_SECRET`）で AES 暗号化した HttpOnly Cookie（`storeAccountCookie: true`）としてブラウザ側のみに保持。

### 10.2 検討した選択肢と却下理由

1. **ローカル SQLite (`better-sqlite3`)**:
   - **却下理由**: Cloud Run のゼロスケールおよび複数インスタンス起動時に、ローカルファイル（`better-auth.db`）が消失・不整合を起こすため本番運用不可。
2. **Cloud Run ＋ Cloud Storage (GCS FUSE マウント) ＋ SQLite**:
   - **却下理由**: ネットワークファイルマウント越しの SQLite は排他ロックを保証できず、複数リクエストで即座に DB 破損（malformed）を起こす致命的なアンチパターンのため絶対禁止。
3. **外部サーバーレス DB（Neon / Turso 等）**:
   - **却下理由**: 無料枠はあるものの、パブリックインターネットに DB エンドポイントが露出する。GCP 内完結・閉域性・シークレット流出リスクの観点から見送り。

### 10.3 ステートレス構成採用の決め手

- **プロダクト思想との完全一致**: 「作成した本のデータもサーバーに置かない」「フィードデータも残さない」という方針同様、サーバー側に個人情報やトークンを一切保存しないため、**「サーバーからのデータ漏洩」リスクが物理的にゼロ**。
- **コスト・運用リスクゼロ**: DB 費用 0 円。DB サーバーのクラッシュ、容量監視、バックアップ、スケールアウト競合の考慮がすべて不要。
- **Meta 審査との親和性**: サーバー上にデータを永続保持しないため、データ削除要件やプライバシーポリシーの整合性が極めて明快。

### 10.4 制約事項と将来 DB を導入する際の基準

- **現在の制約（トレードオフ）**:
  - サーバー側からの「セッション即時失効（強制ログアウト）」ができない（※ただし、将来認可レイヤを挟むことで利用停止は可能）。
  - Cookie の 4KB 制限があるため、余計なデータを詰め込めない。
- **将来 DB を導入するタイミング**:
  - 「ユーザーごとの設定（装丁プリセット等）」や「課金ステータス（有料会員フラグ）」を保存する必要が出た段階で、**Google Cloud Firestore**（毎日5万回アクセス無料、GCP内部通信、IAMキーレス認証）を追加する「ハイブリッド構成」へ移行する。
  - **移行時の注意**: DB クエリは API ハンドラーに直書きせず、`src/lib/db/` などの独立層にカプセル化して実装すること（将来 NoSQL から RDB への乗り換えを容易にするため）。

---

## 11. 法的ページ・グローバルポリシー設計の経緯

### 11.1 背景と目的

- **Meta Live モード審査の必須要件**: Instagram Graph API を本番利用するためには、Meta for Developers の規約に基づく「プライバシーポリシー URL」および「データ削除手順（Data Deletion Instructions）URL」の公開が必須。
- **グローバル展開への備え**: 日本国内の利用者に限らず、将来的な海外展開および Meta 審査員の英語レビューを想定し、日本法（個人情報保護法・電気通信事業法）に加えて EU/UK（GDPR）および米国カリフォルニア州（CCPA/CPRA）の要件を充足する法的ガバナンス体制を初期から構築する。

### 11.2 採用方針と設計意図

1. **グローバル法規制要件の網羅**:
   - **GDPR（EU/UK）対応**: 利用目的ごとに取り扱うデータカテゴリおよび GDPR 第 6 条上の法的根拠（契約履行: Art. 6(1)(b)、正当な利益: Art. 6(1)(f)、同意: Art. 6(1)(a)、法的義務: Art. 6(1)(c)）を表形式で明示。各居住者向けの権利行使規定（アクセス・訂正・消去・データポータビリティ等）を規定。
   - **CCPA / CPRA（米国カリフォルニア州）対応**: 過去 12 か月間の収集カテゴリを開示し、個人情報の「販売（Sale）」および「クロスコンテキスト行動広告目的での共有（Share）」を一切行わない旨、並びに Global Privacy Control (GPC) シグナルへの尊重を明記。
   - **個人情報保護法・電気通信事業法（日本）対応**: 保有個人データの開示請求手続き、および外部送信規律に基づく送信先（Meta Platforms, Inc. / Google LLC）と送信目的・データの開示。
2. **ステートレス・アーキテクチャとの完全整合**:
   - 「投稿データや生成された電子書籍をサーバー上に恒久保存しない（インメモリ一時処理）」というプロダクトのステートレス設計をポリシーの核として明記。
   - 「保持しないため、サーバーからの漏洩リスクが存在しない」「ログアウトまたはブラウザ Cookie 削除により即座に連携・セッションが終了する」という実態に即した説明により、利用者の安心感と Meta 審査における透明性を両立。
3. **静的プリレンダリング（Static Rendering）による確実な配信**:
   - 法的ページ群（`/privacy`, `/privacy/en`, `/terms`, `/data-deletion`）は Server Component として実装し、ビルド時に完全な HTML としてプリレンダリング（Static / SSG）される構成を採用。
   - クライアント側 JavaScript のロードやハイドレーションを待つことなく、審査員や Web クローラーに即座に完全な文書 HTML が返却されるため、Meta のクローラー巡回および人手審査における信頼性を最大化。
4. **日英 2 言語対応と公開構成**:
   - 日本語版（`/privacy`）と英語版（`/privacy/en`）の双方を整備。
   - 一般の UI ナビゲーション（フッター等）からの直リンクは日本語版（`/privacy`）としつつ、URL 直打ちや審査員・海外ユーザー向けに英語版（`/privacy/en`）にもアクセス可能な構成を採用。`LegalPage` コンポーネントに多言語用プロップス（`backLabel`, `categoryLabel`, `updatedAtPrefix` 等）を設け、UI パーツも自然に英語化。
5. **データ削除手順（`/data-deletion`）の 3 段構え設計**:
   - Meta 審査において最も厳格に確認されるデータ削除要件に対し、
     1. アプリ内ログアウト & Cookie 削除によるセッション終了
     2. Instagram Web 版「アプリとウェブサイト」設定（`https://www.instagram.com/accounts/manage_access/`）への直接リンクによる連携解除
     3. サーバー上に投稿データ・生成物を永続保管しないステートレス運用の明記
        の 3 段階で構成し、審査員が直感的に納得できる明確な導線を提供。
6. **お問い合わせ窓口の安全な分離**:
   - GitHub Issues を直接問い合わせ窓口にすると、一般ユーザーや審査員にオープンソースの Issue が露出する懸念があるため、専用の Google フォームを採用。
   - 環境変数 `NEXT_PUBLIC_CONTACT_FORM_URL` でフォーム URL を注入可能とし、未設定時も GitHub Issues へ安全にフォールバックする耐障害性を確保。
7. **CSS セレクタ詳細度の適正化とデザイン刷新**:
   - Tailwind CSS v4 を活用し、見出しアクセントバー、セクション区切り線、十分な行間を確保した可読性の高いモダンレイアウトに刷新。
   - 本文リンク（`[&_:where(a)]:text-blue-600`）に `:where()` を導入して詳細度を加算させない設計とし、子要素のお問い合わせボタン（`!text-white`）の白文字視認性が上書き破壊されないよう保護。
8. **テスト自動化によるリンク切れ防止**:
   - 法的ページ・フッター内のすべての内部リンクおよび外部リンクを DOM 解析（`linkedom`）し、Next.js App Router のソースファイル実在確認と URL 構文検証を自動実行する統合テスト（`app/links.test.tsx`）を配備。CI 上でリンク切れの発生を恒久的に防止。

### 11.3 検討した選択肢と却下・改善理由

- **「Meta 審査用」等の内部向けラベルの表示**:
  - **却下理由**: ページ上に「審査用」と記載されていると、審査員から「本番用ではなく仮設のモックサイトである」と誤認され却下されるリスクがあるため、完全に一般ユーザー向けの本番公式規約として表記を統一。
- **書籍フォーマットの「EPUB」表記への限定**:
  - **改善理由**: 将来的な他フォーマット（PDF、Kindle Mobi 等）の追加や仕様変更を見据え、規約上の定義は「電子書籍」に一般化。
- **外部リンク（`<a>`）によるページ遷移**:
  - **改善理由**: 内部リンクを純粋な `<a>` タグで実装するとページ全体のフルリロードが発生するため、Next.js の `next/link` へ統一し、高速な SPA 画面遷移を実現。

---

## 12. Playwright E2E テスト基盤および OpenAPI モック戦略

### 12.1 背景と課題

1. **コード保守性とベストプラクティス強制**: Playwright E2E テストの増加に伴い、Page Object Model (POM) 構造や Web-First Assertions を機械的・継続的に担保する仕組みが必要。
2. **外部 API（Instagram Graph API）へのアクセス安全性と仕様追従の両立**: E2E テストのたびに本番 Instagram API へアクセスするとレート制限や自動化ボット検知（アカウント制限）のリスクがあり、一方で単純なブラウザモックのみでは Next.js Route Handler 以降のバックエンドコードが検証されない。

### 12.2 採用アーキテクチャ

1. **Oxlint 静的解析 ＋ Agent-SOP による二重ガード**:
   - `.oxlintrc.json`（Oxlint 組み込みルール・公式 `eslint-plugin-playwright`・日本語テスト表記規約）により、`waitForTimeout` / `test.only` / `test.skip` / 条件付き `expect` 禁止、`.spec.ts` での直接ロケータ・`page.goto` 禁止、Custom Fixture（`e2e/fixtures/test.ts`）インポート強制、POM 内での `expect` 禁止およびユーザー視点ロケータ優先を `pnpm lint` で強制。
   - AI エージェント向けに `strands-agents/agent-sop` 形式の作成 SOP（`playwright-e2e-authoring`）およびセルフレビュー SOP（`playwright-e2e-self-review`）を整備。
2. **OpenAPI 3.1 契約検証付きローカルモックサーバー ＋ ハイブリッド E2E（Option A）**:
   - `docs/openapi/instagram-graph-api.openapi.yaml` は外部 Meta OAuth / Graph API（`/oauth/*`, `/access_token`, `/me`, `/me/media`）専用の契約仕様定義であり、`yaml` と `ajv`（`ajv/dist/2020` + `ajv-formats`）で読み込み・レスポンス JSON 検証を行う。
   - 内部 BFF API（`/api/instagram/media`, `/api/instagram/hashtags`, `/api/user/delete`, `/api/epub`, `/api/epub/demo`）は Zod v4 スキーマを API 入出力スキーマの定義元として実行時検証を行い、`scripts/openapi/bff-document.ts` で生成した OpenAPI 3.1.0 仕様に対する実 HTTP レスポンス JSON の OpenAPI 仕様準拠チェックを結合テストで `ajv` を用いて行う。
   - E2E 実行時は `playwright.config.ts` が `openapi-backend` 駆動のローカルモックサーバー（`scripts/mock-instagram-server.mjs`）と E2E 専用 Next.js サーバーを自動起動し、OAuth ログインから Route Handler・`graph-client.ts`・`hashtag-service.ts` まで本番 Instagram に一切触れずに一気通貫で検証する。`/health`・`/mock-avatar.svg` 等のモック固有ルートは YAML に含めず前段で分離する。
   - Vitest（Small / Medium）の HTTP モックは `msw`（Node: `test-fakes/msw/server.ts` の `mswServer` / Browser Mode: `test-fakes/msw/browser.ts` の `mswWorker`）を使用する。Small のデフォルトハンドラ（`test-fakes/msw/handlers.ts`）では `createMockInstagramHandler` を再利用し、Browser Mode 用 `mockServiceWorker.js` は `test-fakes/msw/public/` へ隔離して本番コンテナへ含めない。
   - テストコードでの `globalThis.fetch` 等の直接モックは Oxlint（`testing/no-global-fetch-mock`）で禁止する。
   - エラー応答（502）やローディング待機などの異常系・境界値シナリオは、Custom Fixture 内の `page.route()` ゲートを用いてテストケース単位で完全分離して検証。

---

## 13. BFF API 責務分離・Zod v4 契約管理・環境変数検証標準

[ADR-0002](../adr/0002-api-validation-and-openapi-architecture.md) および [ADR-0004](../adr/0004-bff-route-service-di-and-composition-root.md) に基づき、全 BFF エンドポイントおよび周辺クライアント・環境変数管理に以下の設計標準を適用している（詳細は `.github/instructions/api-bff.instructions.md` および `.agent/skills/bff-api-architecture/SKILL.md` を参照）。

1. **薄層 Route Handler・公開境界（`index.ts` / `index.server.ts`）・`internal/` 分離・引数渡し DI**:
   - `app/api/**/route.ts`（Better Auth 管理下の `/api/auth/[...all]` を除く）は入力パース・認証・配線済みユースケース呼出・HTTP 応答変換のみを担い、ドメインへの呼び出しは `index.server.ts`（先頭に `import "server-only";` を付与）経由に統一する。
   - 低レベル実装・外部通信クライアント・EPUB 組版内部モジュール・汎用並列制御は `internal/` サブディレクトリ（`src/lib/internal/`, `src/lib/epub/internal/`, `src/lib/instagram/internal/`）へ分離し、クライアント共用スキーマ・純粋関数は `index.ts` から明示的名前付きエクスポートで公開する。
   - データ取得元など用途別に差し替わる外部依存を持つサービスは、引数渡し DI（`fn(payload, deps)`）で疎結合化し、具象依存の配線は `src/lib/<domain>/composition.ts`（Composition Root）へ集約する（例: `src/lib/epub/composition.ts` の `generateFeedEpub` / `generateDemoEpub`）。
   - アーキテクチャ境界・循環依存・Node 標準モジュール制限・`process.env` 直参照禁止・UI からの `fetch` 直呼び出し禁止・クライアントでの生 `.json()` / `.text()` / `JSON.parse()` 禁止・React／Next.js／JSDoc／AST 規約・`jsx-a11y` 静的アクセシビリティ検査（静止 JPEG 出力の Satori 表紙レンダラー `cover-renderer.tsx` のみ対象外）・テスト品質／表記規約（日本語タイトル・一時採番禁止・`node:fs/promises` モック禁止・`globalThis.fetch` 等の直接モック禁止）・Type-Aware Linting / 型チェック診断（`oxlint-tsgolint` + `options.typeAware: true` / `options.typeCheck: true` による非同期 Promise 検証・Union `switch` 網羅性・非推奨 API 検知等、`pnpm lint` 先頭で `next typegen` を実行）・未使用 `oxlint-disable` 検知は Oxlint で機械強制する（詳細設定と各ルールの意図は `.oxlintrc.json` のコメントを参照）。自作 JS プラグイン（`scripts/oxlint-plugin-*.mjs`）は `RuleTester` による単体テストで担保し、組み込みルール・外部プラグイン設定の発火確認（`oxlint 設定テスト`）は設定変更時に使い捨てで実施して PR 本文へ記録する（リポジトリ・CI には置かない）。また UI コンポーネント（`src/components/{atoms,molecules,organisms}`・`src/features/*/ui`）の 1:1 `*.test.tsx` コロケーションは `scripts/ui-test-colocation.test.ts`（`pnpm test:small`）で検証し、Client Component へのサーバー実装誤混入は `import "server-only"` により `pnpm build` と Vitest `medium` ブラウザテストで検知する。
2. **Zod v4（`.meta()`）単一ソース化と厳格バリデーション**:
   - クエリ・リクエストボディ・レスポンスおよび共通エラー（`BffErrorResponse`）を Zod v4 スキーマから単一ソース化し、不正クエリ（範囲外・小数・日付逆転等）は HTTP `400` として厳格に拒否する。`/api/epub` と `/api/epub/demo` も共通の `EpubRequestBodySchema` へ統一し、デモ時はサーバー側正本から選択抽出する。
   - 書籍タイトル必須チェック（`validateEpubTitle`）や絞り込み期間チェック（`validateFeedFilter`）はクライアント UI と同一 Zod スキーマを `index.ts` 経由で共有する。
3. **共通 HTTP エラーマッピングと非公開 OpenAPI 3.1 生成**:
   - `@/lib/http/index.server`（`toApiErrorResponse`）と `@/lib/http`（`ApiValidationError` / `ApiUnauthorizedError` / `ApiErrorResponseSchema`）により、全 BFF ルートのステータスコードを `400` / `401` / `InstagramGraphApiError.recommendedHttpStatus` / `500` に統一する。
   - `scripts/openapi/bff-document.ts` に全 5 BFF エンドポイントを統合し（スキーマはクライアント共用 `index.ts` から参照）、`bff-document.test.ts` の自動ルート網羅・`/api/openapi*` 非公開テストと `pnpm lint:openapi`（Redocly CLI）で仕様の健全性および非公開方針（ADR-0002）を常時検証する。
4. **ドメイン別クライアント API ラッパー・構造化ロギングと遅延評価型環境変数検証**:
   - `src/lib/client/`（`api-client.ts`, `epub.ts`, `instagram.ts`, `user.ts`, `logger.ts`）にドメイン別の API 呼び出し・エラー詳細抽出・Zod ランタイムレスポンス検証およびブラウザ向け構造化ロガーを集約する（フロントエンド層からの `fetch` 直呼び出しおよび `api-client.ts` 以外のクライアントモジュールでの生 `.json()` / `.text()` / `JSON.parse()` 呼び出しは `pnpm lint` で禁止）。
   - `src/lib/env.ts` に遅延評価型 Zod v4 アクセサを集約し、ビルドやテストを阻害せずに URL・`LOG_LEVEL`（`silent` 対応）・`NEXT_PUBLIC_LOG_LEVEL` 等の環境変数を実行時検証する（`src/lib/env.ts` 以外のアプリコードでの `process.env` 直参照は `pnpm lint` で禁止）。
   - `.oxlintrc.json` の `eslint/no-console: "error"` により `app/**`・`src/**` の `console.*` 直書きを禁止し、サーバーは `@/lib/logger`（LogTape + Winston、本番 Cloud Logging 1 行 JSON、`import "server-only"`）、クライアントは `@/lib/client/logger`（LogTape + `getConsoleSink`）へ統一する。

---

## 14. Architecture Decision Records (ADR)

設計上の主要な意思決定ログは `docs/adr/` 配下に記録しています。

- [ADR-0001: Instagram OAuth ログイン時の再認証制御とアカウント切り替え導線の設計](../adr/0001-instagram-oauth-login-and-account-switching.md)
- [ADR-0002: Next.js Route Handler の責務分離と Zod v4 ＋ `zod-openapi` による BFF 契約管理](../adr/0002-api-validation-and-openapi-architecture.md)
- [ADR-0003: EPUB 各ページタイトルの一括テンプレート設計と TSX 章レンダリングへの移行](../adr/0003-chapter-title-template-and-epub-tsx-rendering.md)
- [ADR-0004: BFF Route Handler の責務と「引数渡し DI ＋ `composition.ts`」によるサービス疎結合化](../adr/0004-bff-route-service-di-and-composition-root.md)
- [ADR-0005: 3 ストア対応 EPUB 3 固定レイアウト（写真集）アーキテクチャおよび `html-to-epub` パッチ運用方針](../adr/0005-fixed-layout-epub3-photo-book-architecture.md)
- [ADR-0006: OpenAPI 契約検証とモックサーバー／Vitest HTTP モックの標準化（`yaml` + `ajv` + `openapi-backend` + `msw`）](../adr/0006-openapi-contract-validation-and-mocking-architecture.md)
