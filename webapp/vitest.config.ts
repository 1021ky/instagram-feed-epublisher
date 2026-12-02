import { createRequire } from "node:module";
import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const require = createRequire(import.meta.url);
const serverOnlyPackageDir = path.dirname(require.resolve("server-only"));
const serverOnlyReactServerEntry = path.join(serverOnlyPackageDir, "empty.js");

const commonAlias = {
  "@": path.resolve(__dirname, "./src"),
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve: {
          alias: {
            ...commonAlias,
            // small プロジェクトでは Route Handler / サーバー層テストと Client Component の renderToStaticMarkup テストが同居する。
            // React 19 は ssr.resolve.conditions に react-server を渡すと useState 等が無効化されるため、
            // server-only パッケージのみ react-server エントリ（empty.js）へ解決する（medium プロジェクトには適用しない）。
            "server-only": serverOnlyReactServerEntry,
          },
          conditions: ["react-server"],
        },
        esbuild: {
          jsx: "automatic",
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
          },
        },
      },
      {
        plugins: [react()],
        optimizeDeps: {
          include: ["server-only"],
        },
        resolve: {
          alias: {
            ...commonAlias,
            "next/link": path.resolve(__dirname, "./test-fakes/next-link.tsx"),
            "next/image": path.resolve(__dirname, "./test-fakes/next-image.tsx"),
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
            provider: "playwright",
            headless: true,
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
