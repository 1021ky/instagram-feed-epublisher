import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { loadLayoutCss, renderChapterHtml } from "./template-renderer";

/** 単一画像投稿の標準的なレンダリング入力データ */
const baseRenderInput = {
  title: "Post 1: 2026/09/01",
  imagePaths: ["file:///tmp/image-1.jpg"],
  caption: "シンプルなキャプション #test",
  postUrl: "https://instagram.com/p/sample-1",
};

describe("EPUB レイアウト CSS 読み込み (loadLayoutCss)", () => {
  it("book_layout/layout.css を読み込みカルーセル改ページ用スタイルを含むこと", async () => {
    const css = await loadLayoutCss();
    expect(css).toContain(".carousel-page");
    expect(css).toContain("page-break-before: always;");
    expect(css).toContain("break-before: page;");
  });
});

describe("EPUB 章 HTML の TSX レンダリング (renderChapterHtml)", () => {
  it("単一画像投稿でタイトル・画像・キャプション・元投稿リンクを順序通りに出力すること", async () => {
    const html = await renderChapterHtml(baseRenderInput);

    expect(html).toContain("<h1>Post 1: 2026/09/01</h1>");
    expect(html).toContain('<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image"/>');
    expect(html).toContain('<p class="caption">シンプルなキャプション #test</p>');
    expect(html).toContain(
      '<p class="post-link"><a href="https://instagram.com/p/sample-1">Instagramで元の投稿を見る</a></p>',
    );

    const h1Pos = html.indexOf("<h1>");
    const imgPos = html.indexOf("<img ");
    const captionPos = html.indexOf('<p class="caption">');
    const linkPos = html.indexOf('<p class="post-link">');
    expect(h1Pos).toBeLessThan(imgPos);
    expect(imgPos).toBeLessThan(captionPos);
    expect(captionPos).toBeLessThan(linkPos);
  });

  it("カルーセル投稿で1枚目にタイトル+画像、2枚目以降はタイトルなしの改ページ画像、最終画像のあとにキャプションと元投稿リンクを配置すること", async () => {
    const html = await renderChapterHtml({
      title: "Post 2: 2026/09/02",
      imagePaths: ["file:///tmp/c1.jpg", "file:///tmp/c2.jpg", "file:///tmp/c3.jpg"],
      caption: "旅の思い出",
      postUrl: "https://instagram.com/p/carousel-1",
    });

    // タイトル見出しは先頭に1つだけ
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain("<h1>Post 2: 2026/09/02</h1>");
    // 2枚目・3枚目は carousel-page で改ページされる
    expect(html.match(/class="carousel-page"/g)).toHaveLength(2);
    expect(html).toContain(
      '<div class="carousel-page"><img src="file:///tmp/c2.jpg" alt="Instagram Post Image"/></div>',
    );
    expect(html).toContain(
      '<div class="carousel-page"><img src="file:///tmp/c3.jpg" alt="Instagram Post Image"/></div>',
    );

    // 情報の流れ: タイトル -> 画像1 -> 画像2 -> 画像3 -> キャプション -> 元投稿リンク
    const img1Pos = html.indexOf("file:///tmp/c1.jpg");
    const img2Pos = html.indexOf("file:///tmp/c2.jpg");
    const img3Pos = html.indexOf("file:///tmp/c3.jpg");
    const captionPos = html.indexOf('<p class="caption">旅の思い出</p>');
    const linkPos = html.indexOf('<p class="post-link">');
    expect(img1Pos).toBeLessThan(img2Pos);
    expect(img2Pos).toBeLessThan(img3Pos);
    expect(img3Pos).toBeLessThan(captionPos);
    expect(captionPos).toBeLessThan(linkPos);
  });

  it.each([
    {
      label: "HTML/XML 特殊文字 (&, <, >, \", ')",
      input: {
        ...baseRenderInput,
        title: `Title <script> & "quote" 'single'`,
        caption: `本文 <html> & "テスト"`,
        postUrl: "https://instagram.com/p/1?utm_source=test&ref=share",
      },
      expectedContained: [
        "Title &lt;script&gt; &amp; &quot;quote&quot; &#x27;single&#x27;",
        "本文 &lt;html&gt; &amp; &quot;テスト&quot;",
        "https://instagram.com/p/1?utm_source=test&amp;ref=share",
      ],
      expectedNotContained: ["<script>", "<html>"],
    },
    {
      label: "ドル記号特殊パターン ($&, $$, $') や内部識別子 ({post_url}, {caption_html})",
      input: {
        ...baseRenderInput,
        title: "Price $& $$ $' {post_url} {caption_html}",
        caption: "金額 $& {chapter_title}",
      },
      expectedContained: [
        "<h1>Price $&amp; $$ $&#x27; {post_url} {caption_html}</h1>",
        '<p class="caption">金額 $&amp; {chapter_title}</p>',
      ],
      expectedNotContained: ["<h1>Price {chapter_title}"],
    },
    {
      label: "改行と絵文字を含むキャプション",
      input: {
        ...baseRenderInput,
        caption: "1行目\n2行目 🎉\n3行目",
      },
      expectedContained: ["1行目<br/>2行目 🎉<br/>3行目"],
      expectedNotContained: ["&lt;br"],
    },
  ])(
    "$label を安全にエスケープ・描画すること",
    async ({ input, expectedContained, expectedNotContained }) => {
      const html = await renderChapterHtml(input);

      for (const expected of expectedContained) {
        expect(html).toContain(expected);
      }
      for (const forbidden of expectedNotContained) {
        expect(html).not.toContain(forbidden);
      }

      const wrapped = `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body>${html}</body></html>`;
      const { document } = parseHTML(wrapped);
      expect(document.querySelectorAll("parsererror")).toHaveLength(0);
    },
  );
});
