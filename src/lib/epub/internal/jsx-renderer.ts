/**
 * @file React 要素（JSX）を静的 HTML マークアップ文字列へ変換するサーバー側レンダリングヘルパー。
 */
import type * as React from "react";

/**
 * React 要素を `react-dom/server` の `renderToStaticMarkup` で静的マークアップ文字列に変換します。
 * Next.js App Router の静的解析による制限を避けるため、実行時に動的 import で読み込みます。
 */
export async function renderJsxToStaticMarkup(element: React.ReactElement): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(element);
}
