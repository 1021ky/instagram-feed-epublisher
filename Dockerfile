# syntax=docker/dockerfile:1

# 1. Base stage
FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN npm install -g pnpm@12.26.0

# 2. Dependencies stage
FROM base AS deps
WORKDIR /app

# lockfile・package.json・workspace設定・ライブラリパッチをコピー
COPY pnpm-lock.yaml package.json pnpm-workspace.yaml ./
COPY patches ./patches

# 依存パッケージのインストール（キャッシュ活用）
RUN pnpm install --frozen-lockfile --allow-build=puppeteer

# 3. Builder stage
FROM base AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# ビルド時環境変数（Next.js クライアントバンドル・静的ページへのインライン埋め込み）
ARG NEXT_PUBLIC_CONTACT_FORM_URL
ENV NEXT_PUBLIC_CONTACT_FORM_URL=$NEXT_PUBLIC_CONTACT_FORM_URL

# ビルド実行
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN pnpm build

# 4. Runner stage
FROM node:24-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=8080
ENV HOSTNAME="0.0.0.0"

# セキュリティ向上のため非 root ユーザーを作成
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 -g nodejs nextjs

# 静的アセットと standalone 成果物をコピー
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public* ./public/

# EPUB 生成に必要なレイアウトテンプレートと html-to-epub テンプレートを確実に配置
COPY --from=builder --chown=nextjs:nodejs /app/book_layout ./book_layout
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@lesjoursfr/html-to-epub/templates ./node_modules/@lesjoursfr/html-to-epub/templates

USER nextjs

EXPOSE 8080

CMD ["node", "server.js"]
