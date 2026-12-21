/**
 * @file 固定レイアウト EPUB 写真ページ・キャプションページの TSX レンダリングおよび CSS 読み込みの単体テスト。
 */
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import {
  buildImageAltText,
  loadLayoutCss,
  renderAuthorIntroPageHtml,
  renderCaptionPageHtml,
  renderEditorialPageHtml,
  renderPhotoPageHtml,
  type RenderCaptionPageInput,
  type RenderPhotoPageInput,
} from "./template-renderer";

/** 単一写真ページの標準レンダリング入力データ */
const basePhotoInput: RenderPhotoPageInput = {
  title: "Post 1: 2026/09/01",
  image: { src: "file:///tmp/image-1.jpg", width: 1080, height: 1350 },
  imageIndex: 0,
  totalImages: 1,
};

/** キャプションページの標準レンダリング入力データ */
const baseCaptionInput: RenderCaptionPageInput = {
  title: "Post 1: 2026/09/01",
  caption: "シンプルなキャプション #test",
  postUrl: "https://instagram.com/p/sample-1",
  showTitle: true,
  showPostLink: true,
};

describe("EPUB レイアウト CSS 読み込み (loadLayoutCss)", () => {
  it("book_layout/layout.css が固定レイアウト 1200x1920・TTF 埋め込みフォント・写真/キャプション用スタイルを含み vh や object-fit を含まないこと", async () => {
    const css = await loadLayoutCss();

    expect(css).toContain("@font-face");
    expect(css).toContain("fonts/NotoSansJP-Regular.ttf");
    expect(css).toContain("fonts/NotoSansJP-Bold.ttf");
    expect(css).toContain("width: 1200px;");
    expect(css).toContain("height: 1920px;");
    expect(css).toContain(".photo-page");
    expect(css).toContain(".caption-page");
    expect(css).not.toContain("vh");
    expect(css).not.toContain("object-fit");
  });
});

describe("画像代替テキスト生成 (buildImageAltText)", () => {
  it.each([
    {
      label: "単一画像投稿",
      title: "Post 1: 2026/09/01",
      imageIndex: 0,
      totalImages: 1,
      expected: "Post 1: 2026/09/01 の写真",
    },
    {
      label: "カルーセル投稿の 2 枚目（全 3 枚）",
      title: "Post 2: 2026/09/02",
      imageIndex: 1,
      totalImages: 3,
      expected: "Post 2: 2026/09/02 の写真（2/3）",
    },
    {
      label: "タイトルが空白のみの場合のフォールバック",
      title: "   ",
      imageIndex: 0,
      totalImages: 1,
      expected: "投稿 の写真",
    },
  ])(
    "$label の代替テキストが '$expected' になること",
    ({ title, imageIndex, totalImages, expected }) => {
      expect(buildImageAltText(title, imageIndex, totalImages)).toBe(expected);
    },
  );
});

describe("固定レイアウト写真ページの TSX レンダリング (renderPhotoPageHtml)", () => {
  it("写真ページがギャラリー中央配置コンテナと意味ある alt・width/height を含みタイトルやキャプションを含まないこと", async () => {
    const html = await renderPhotoPageHtml(basePhotoInput);

    expect(html).toContain('class="photo-page"');
    expect(html).toContain('class="photo-frame"');
    expect(html).toContain(
      '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真" width="1080" height="1350"/>',
    );
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("caption");
    expect(html).not.toContain("post-link");
  });

  it.each([
    {
      label: "正の整数サイズ指定 (1080x1350)",
      width: 1080,
      height: 1350,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真" width="1080" height="1350"/>',
    },
    {
      label: "小数サイズ指定 (四捨五入して整数出力)",
      width: 1080.4,
      height: 1349.6,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真" width="1080" height="1350"/>',
    },
    {
      label: "サイズ未指定 (両方 undefined)",
      width: undefined,
      height: undefined,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真"/>',
    },
    {
      label: "幅のみ指定 (高さが undefined)",
      width: 1080,
      height: undefined,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真"/>',
    },
    {
      label: "高さのみ指定 (幅が undefined)",
      width: undefined,
      height: 1350,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真"/>',
    },
    {
      label: "幅が 0 の境界値",
      width: 0,
      height: 1200,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真"/>',
    },
    {
      label: "負数サイズ指定",
      width: -100,
      height: 1200,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真"/>',
    },
    {
      label: "NaN 指定",
      width: Number.NaN,
      height: 1200,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真"/>',
    },
    {
      label: "Infinity 指定",
      width: Number.POSITIVE_INFINITY,
      height: 1200,
      expectedImgTag:
        '<img class="photo-image" src="file:///tmp/image-1.jpg" alt="Post 1: 2026/09/01 の写真"/>',
    },
  ])(
    "画像サイズ属性の境界値 ($label) が期待どおり出力されること",
    async ({ width, height, expectedImgTag }) => {
      const html = await renderPhotoPageHtml({
        ...basePhotoInput,
        image: { src: "file:///tmp/image-1.jpg", width, height },
      });

      expect(html).toContain(expectedImgTag);
    },
  );
});

describe("固定レイアウトキャプションページの TSX レンダリング (renderCaptionPageHtml)", () => {
  it("1 ページ完結のキャプションページでタイトル・本文・元投稿リンクを順序通り出力すること", async () => {
    const html = await renderCaptionPageHtml(baseCaptionInput);

    expect(html).toContain('<div class="caption-page">');
    expect(html).toContain('<h1 class="caption-title">Post 1: 2026/09/01</h1>');
    expect(html).toContain('<p class="caption">シンプルなキャプション #test</p>');
    expect(html).toContain(
      '<p class="post-link"><a href="https://instagram.com/p/sample-1">Instagramで元の投稿を見る</a></p>',
    );

    const h1Pos = html.indexOf("<h1");
    const captionPos = html.indexOf('<p class="caption">');
    const linkPos = html.indexOf('<p class="post-link">');
    expect(h1Pos).toBeLessThan(captionPos);
    expect(captionPos).toBeLessThan(linkPos);
  });

  it("空キャプション時は空の p.caption 要素を出力せずタイトルとリンクのみ描画すること", async () => {
    const html = await renderCaptionPageHtml({
      ...baseCaptionInput,
      caption: "",
    });

    expect(html).toContain('<h1 class="caption-title">Post 1: 2026/09/01</h1>');
    expect(html).not.toContain('class="caption"');
    expect(html).toContain('<p class="post-link">');
  });

  it("分割時の続きページ（showTitle=false, showPostLink=false）は本文段落のみ出力すること", async () => {
    const html = await renderCaptionPageHtml({
      ...baseCaptionInput,
      caption: "2ページ目の本文テキスト",
      showTitle: false,
      showPostLink: false,
    });

    expect(html).not.toContain("<h1");
    expect(html).toContain('<p class="caption">2ページ目の本文テキスト</p>');
    expect(html).not.toContain("post-link");
  });

  it.each([
    {
      label: "HTML/XML 特殊文字 (&, <, >, \", ')",
      input: {
        ...baseCaptionInput,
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
        ...baseCaptionInput,
        title: "Price $& $$ $' {post_url} {caption_html}",
        caption: "金額 $& {chapter_title}",
      },
      expectedContained: [
        '<h1 class="caption-title">Price $&amp; $$ $&#x27; {post_url} {caption_html}</h1>',
        '<p class="caption">金額 $&amp; {chapter_title}</p>',
      ],
      expectedNotContained: ["{chapter_title}</h1>"],
    },
    {
      label: "改行と絵文字を含むキャプション",
      input: {
        ...baseCaptionInput,
        caption: "1行目\n2行目 🎉\n3行目",
      },
      expectedContained: ["1行目<br/>2行目 🎉<br/>3行目"],
      expectedNotContained: ["&lt;br"],
    },
  ])(
    "$label を安全にエスケープ・整形式 XHTML として描画すること",
    async ({ input, expectedContained, expectedNotContained }) => {
      const html = await renderCaptionPageHtml(input);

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

describe("まえがき・あとがき・著者紹介ページの TSX レンダリング", () => {
  it("renderEditorialPageHtml が 1 ページ目で見出しと改行付き本文を出力すること", async () => {
    const html = await renderEditorialPageHtml({
      title: "まえがき",
      text: "はじめまして\nよろしく",
      showTitle: true,
    });

    expect(html).toContain('<div class="editorial-page">');
    expect(html).toContain('<h1 class="caption-title">まえがき</h1>');
    expect(html).toContain('<p class="caption">はじめまして<br/>よろしく</p>');
  });

  it("renderAuthorIntroPageHtml がアイコン・著者名・Instagram URL・連絡先・紹介文を整形式 XHTML で出力すること", async () => {
    const html = await renderAuthorIntroPageHtml({
      text: "写真好きの記録です。",
      showTitle: true,
      showAuthorHeader: true,
      author: "@creator",
      instagramUrl: "https://instagram.com/creator",
      contact: "creator@example.com",
      avatarSrc: "file:///tmp/author-avatar.jpg",
    });

    expect(html).toContain('<h1 class="caption-title">著者紹介</h1>');
    expect(html).toContain(
      '<img class="author-avatar" src="file:///tmp/author-avatar.jpg" alt="@creatorのプロフィールアイコン" width="140" height="140"/>',
    );
    expect(html).toContain('<p class="author-name">@creator</p>');
    expect(html).toContain(
      '<a href="https://instagram.com/creator">https://instagram.com/creator</a>',
    );
    expect(html).toContain('<p class="author-detail">creator@example.com</p>');
    expect(html).toContain('<p class="caption">写真好きの記録です。</p>');
  });

  it("renderAuthorIntroPageHtml がアイコンなし・危険な URL スキームの場合に安全にフォールバックすること", async () => {
    const html = await renderAuthorIntroPageHtml({
      text: "紹介文のみ",
      showTitle: true,
      showAuthorHeader: true,
      instagramUrl: "javascript:alert(1)",
    });

    expect(html).not.toContain("author-avatar");
    expect(html).not.toContain("<a ");
    expect(html).toContain("javascript:alert(1)");
  });
});
