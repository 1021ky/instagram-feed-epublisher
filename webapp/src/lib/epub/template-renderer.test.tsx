/**
 * @file EPUB 章 HTML の TSX レンダリングおよびレイアウト CSS 読み込みの単体テスト。
 */
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { loadLayoutCss, renderChapterHtml, type RenderChapterHtmlInput } from "./template-renderer";

/** 単一画像投稿の標準的なレンダリング入力データ */
const baseRenderInput: RenderChapterHtmlInput = {
  title: "Post 1: 2026/09/01",
  images: [{ src: "file:///tmp/image-1.jpg", width: 1080, height: 1350 }],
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
  it("単一画像投稿でインラインstyleを含まず、タイトル・width/height付き画像・キャプション・元投稿リンクを順序通りに出力すること", async () => {
    const html = await renderChapterHtml(baseRenderInput);

    expect(html).not.toContain("<style>");
    expect(html).toContain("<h1>Post 1: 2026/09/01</h1>");
    expect(html).toContain(
      '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image" width="1080" height="1350"/>',
    );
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

  it("カルーセル投稿で1枚目にタイトル+画像、2枚目以降はタイトルなしの改ページ画像（各画像にwidth/height付与）、最終画像のあとにキャプションと元投稿リンクを配置すること", async () => {
    const html = await renderChapterHtml({
      title: "Post 2: 2026/09/02",
      images: [
        { src: "file:///tmp/c1.jpg", width: 1080, height: 1080 },
        { src: "file:///tmp/c2.jpg", width: 960, height: 1200 },
        { src: "file:///tmp/c3.jpg" },
      ],
      caption: "旅の思い出",
      postUrl: "https://instagram.com/p/carousel-1",
    });

    // タイトル見出しは先頭に1つだけ
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain("<h1>Post 2: 2026/09/02</h1>");
    expect(html).toContain(
      '<img src="file:///tmp/c1.jpg" alt="Instagram Post Image" width="1080" height="1080"/>',
    );
    // 2枚目・3枚目は carousel-page で改ページされる
    expect(html.match(/class="carousel-page"/g)).toHaveLength(2);
    expect(html).toContain(
      '<div class="carousel-page"><img src="file:///tmp/c2.jpg" alt="Instagram Post Image" width="960" height="1200"/></div>',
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
      label: "正の整数サイズ指定 (1080x1350)",
      width: 1080,
      height: 1350,
      expectedImgTag:
        '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image" width="1080" height="1350"/>',
    },
    {
      label: "小数サイズ指定 (四捨五入して整数出力)",
      width: 1080.4,
      height: 1349.6,
      expectedImgTag:
        '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image" width="1080" height="1350"/>',
    },
    {
      label: "サイズ未指定 (両方 undefined)",
      width: undefined,
      height: undefined,
      expectedImgTag: '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image"/>',
    },
    {
      label: "幅のみ指定 (高さが undefined)",
      width: 1080,
      height: undefined,
      expectedImgTag: '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image"/>',
    },
    {
      label: "高さのみ指定 (幅が undefined)",
      width: undefined,
      height: 1350,
      expectedImgTag: '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image"/>',
    },
    {
      label: "幅が 0 の境界値",
      width: 0,
      height: 1200,
      expectedImgTag: '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image"/>',
    },
    {
      label: "負数サイズ指定",
      width: -100,
      height: 1200,
      expectedImgTag: '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image"/>',
    },
    {
      label: "NaN 指定",
      width: Number.NaN,
      height: 1200,
      expectedImgTag: '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image"/>',
    },
    {
      label: "Infinity 指定",
      width: Number.POSITIVE_INFINITY,
      height: 1200,
      expectedImgTag: '<img src="file:///tmp/image-1.jpg" alt="Instagram Post Image"/>',
    },
  ])(
    "画像サイズ属性の境界値 ($label) が期待どおり出力されること",
    async ({ width, height, expectedImgTag }) => {
      const html = await renderChapterHtml({
        ...baseRenderInput,
        images: [{ src: "file:///tmp/image-1.jpg", width, height }],
      });

      expect(html).toContain(expectedImgTag);
    },
  );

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
