import { createRequire } from "node:module";
import path from "path";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";

const require = createRequire(import.meta.url);
const serverOnlyPackageDir = path.dirname(require.resolve("server-only"));
const serverOnlyReactServerEntry = path.join(serverOnlyPackageDir, "empty.js");
const isVitestRuntime = Boolean(process.env.VITEST);
const isHtmlReportEnabled = process.env.VITEST_HTML_REPORT === "true";

const commonAlias = {
  "@": path.resolve(import.meta.dirname, "./src"),
};

export default defineConfig({
  test: {
    ...(isHtmlReportEnabled
      ? { reporters: [...configDefaults.reporters, ["html", { singleFile: true }]] }
      : {}),
    projects: [
      {
        plugins: [react()],
        resolve: {
          tsconfigPaths: true,
          alias: {
            ...commonAlias,
            // small プロジェクトでは Route Handler / サーバー層テストと Client Component の renderToStaticMarkup テストが同居する。
            // Node 環境の Vitest 3.2 では外部依存の server-only が Vite の resolve.conditions を経由せず Node 側で解決される一方、
            // ssr.resolve.conditions へ react-server を設定すると React 19 のクライアントフック（useState 等）が無効化されるため、
            // resolve.conditions: ["react-server"] とあわせて server-only のみ react-server エントリ（empty.js）へ明示解決する。
            // medium ブラウザプロジェクトには設定しないことで Client Component への誤混入検知を維持する。
            "server-only": serverOnlyReactServerEntry,
          },
          conditions: ["react-server"],
        },
        oxc: {
          jsx: {
            runtime: "automatic",
          },
        },
        test: {
          name: "small",
          globals: true,
          environment: "node",
          include: ["**/*.test.{ts,tsx}"],
          exclude: ["**/node_modules/**", "**/dist/**", "**/e2e/**", "**/*.browser.test.{ts,tsx}"],
          setupFiles: ["./vitest.setup.ts"],
          env: {
            NODE_ENV: "test",
            BETTER_AUTH_URL: "http://localhost:3000",
          },
        },
      },
      {
        plugins: [react()],
        publicDir: path.resolve(import.meta.dirname, "./test-fakes/msw/public"),
        devtools: isVitestRuntime ? false : { apply: "serve" },
        optimizeDeps: {
          include: ["@logtape/logtape", "server-only"],
          // server-only 境界テストで index.server.ts / logger.ts の拒否を検証する際、
          // サーバー専用依存の遅延プリバンドルによるテスト途中リロードを防ぐ
          exclude: [
            "@lesjoursfr/html-to-epub",
            "@logtape/adaptor-winston",
            "better-auth",
            "better-auth/next-js",
            "better-auth/plugins",
            "fontkit",
            "linebreak",
            "linkedom",
            "next/server",
            "p-retry",
            "react-dom/server",
            "satori",
            "sharp",
            "subset-font",
            "winston",
          ],
        },
        resolve: {
          tsconfigPaths: true,
          alias: {
            ...commonAlias,
            "next/link": path.resolve(import.meta.dirname, "./test-fakes/next-link.tsx"),
            "next/image": path.resolve(import.meta.dirname, "./test-fakes/next-image.tsx"),
          },
        },
        server: {
          forwardConsole: {
            unhandledErrors: true,
            logLevels: ["warn", "error"],
          },
        },
        test: {
          name: "medium",
          globals: true,
          include: ["**/*.browser.test.{ts,tsx}"],
          exclude: ["**/node_modules/**", "**/dist/**", "**/e2e/**"],
          setupFiles: ["./vitest.browser.setup.ts"],
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: "chromium" }],
            traceView: { mode: "failure-only", ariaSnapshot: true },
          },
        },
      },
    ],
  },
});
