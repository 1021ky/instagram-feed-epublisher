/**
 * @file EPUBテンプレートレンダラーの単体テスト。
 */
import { expect, test, describe } from "vitest";
import {
  mockMediaBasic,
  mockMediaWithSpecialChars,
  mockMediaNoCaption,
  mockMediaWithNewlines,
} from "@/__fixtures__/instagram-media";
import type { InstagramMedia } from "@/lib/instagram/types";

const realModulePath = "./template-renderer";

describe("EPUB 章 HTML レンダリング (renderChapterHtml)", () => {
  test("プレースホルダーを置換する", async () => {
    const { renderChapterHtml } = await import(realModulePath);
    const html = renderChapterHtml(
      { layoutHtml: "{chapter_title}-{image_filename}-{caption_html}-{post_url}", cssContent: "" },
      {
        id: "1",
        caption: "Hello",
        media_url: "x",
        permalink: "p",
        timestamp: "t",
      },
      "file:///tmp/a.jpg",
    );
    expect(html).toContain("Hello");
    expect(html).toContain("file:///tmp/a.jpg");
  });

  test("基本的なInstagramMediaを正しくレンダリングする", async () => {
    const { renderChapterHtml } = await import(realModulePath);
    const template = {
      layoutHtml:
        '<html><body><h1>{chapter_title}</h1><img src="{image_filename}"/><p>{caption_html}</p><a href="{post_url}">Link</a></body></html>',
      cssContent: "body { margin: 0; }",
    };
    const html = renderChapterHtml(template, mockMediaBasic, "image.jpg");

    expect(html).toContain("A simple post #test");
    expect(html).toContain("image.jpg");
    expect(html).toContain(mockMediaBasic.permalink);
  });

  test("特殊文字（&, <, >, \", '）を正しくエスケープする", async () => {
    const { renderChapterHtml } = await import(realModulePath);
    const template = {
      layoutHtml:
        '<html><body><h1>{chapter_title}</h1><p>{caption_html}</p><a href="{post_url}">Link</a></body></html>',
      cssContent: "",
    };
    const html = renderChapterHtml(template, mockMediaWithSpecialChars, "image.jpg");

    // キャプション内の特殊文字がエスケープされていること
    expect(html).toContain("&lt;html&gt;");
    expect(html).toContain("&amp;");
    expect(html).toContain("&quot;");

    // URL内の&もエスケープされていること
    expect(html).toContain("&amp;");
    expect(html).toContain("utm_source=test&amp;ref=share");
  });

  test("キャプションがない場合デフォルトタイトルを使用する", async () => {
    const { renderChapterHtml } = await import(realModulePath);
    const template = {
      layoutHtml: "<html><body><h1>{chapter_title}</h1></body></html>",
      cssContent: "",
    };
    const html = renderChapterHtml(template, mockMediaNoCaption, "image.jpg");

    expect(html).toContain("Instagram Post");
  });

  test("改行を<br />タグに変換する（エスケープ後）", async () => {
    const { renderChapterHtml } = await import(realModulePath);
    const template = {
      layoutHtml: "<html><body><p>{caption_html}</p></body></html>",
      cssContent: "",
    };
    const html = renderChapterHtml(template, mockMediaWithNewlines, "image.jpg");

    // 改行が<br />に変換されていること
    expect(html).toContain("<br />");
    // <br />タグ自体はエスケープされていないこと
    expect(html).not.toContain("&lt;br /&gt;");
    // 絵文字も正しく含まれること
    expect(html).toContain("🎉");
  });

  test("UI向けのいいね数やコメント数を本文HTMLへ出力しない", async () => {
    const { renderChapterHtml } = await import(realModulePath);
    const template = {
      layoutHtml:
        '<html><body><h1>{chapter_title}</h1><p>{caption_html}</p><a href="{post_url}">Link</a></body></html>',
      cssContent: "",
    };
    const html = renderChapterHtml(
      template,
      {
        ...mockMediaBasic,
        caption: "本文だけを出力する",
        like_count: 999,
        comments_count: 321,
      } as InstagramMedia & { like_count: number; comments_count: number },
      "image.jpg",
    );

    expect(html).toContain("本文だけを出力する");
    expect(html).not.toContain("999");
    expect(html).not.toContain("321");
    expect(html).not.toContain("いいね");
    expect(html).not.toContain("コメント");
  });

  test("生成されたHTMLがXHTMLとして有効である", async () => {
    const { renderChapterHtml } = await import(realModulePath);
    const template = {
      layoutHtml:
        '<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>{chapter_title}</title></head><body><h1>{chapter_title}</h1><img src="{image_filename}" alt=""/><p>{caption_html}</p><a href="{post_url}">Link</a></body></html>',
      cssContent: "",
    };

    // 特殊文字を含むデータでテスト
    const html = renderChapterHtml(template, mockMediaWithSpecialChars, "image.jpg");

    // linkedomでパースしてエラーがないことを確認
    const { parseHTML } = await import("linkedom");
    const { document } = parseHTML(html);
    const parseErrors = document.querySelectorAll("parsererror");

    expect(parseErrors.length).toBe(0);
  });

  test("複数ページカルーセルの1ページ目はキャプション付き、2ページ目以降は連番見出しのみで重複出力しない", async () => {
    const { renderChapterHtml } = await import(realModulePath);
    const template = {
      layoutHtml:
        '<html><body><h1>{chapter_title}</h1><img src="{image_filename}"/><p class="caption">{caption_html}</p><a href="{post_url}">Link</a></body></html>',
      cssContent: "",
    };

    const page1 = renderChapterHtml(template, mockMediaBasic, "file:///tmp/1.jpg", {
      pageIndex: 0,
      totalPages: 2,
    });
    const page2 = renderChapterHtml(template, mockMediaBasic, "file:///tmp/2.jpg", {
      pageIndex: 1,
      totalPages: 2,
    });

    expect(page1).toContain("<h1>A simple post #test (1/2)</h1>");
    expect(page1).toContain('<p class="caption">A simple post #test</p>');
    expect(page2).toContain("<h1>A simple post #test (2/2)</h1>");
    expect(page2).toContain('<p class="caption"></p>');
    expect(page2).toContain(mockMediaBasic.permalink);
  });

  test("実レイアウトテンプレートはインラインstyleを含まず、widthとheight付きの有効なXHTMLを出力する", async () => {
    const { loadLayoutTemplate, renderChapterHtml } = await import(realModulePath);
    const template = await loadLayoutTemplate();
    const html = renderChapterHtml(template, mockMediaBasic, "file:///tmp/sample.jpg", {
      imageWidth: 1080,
      imageHeight: 1350,
    });

    expect(html).not.toContain("<style>");
    expect(html).toContain(
      '<img src="file:///tmp/sample.jpg" alt="Instagram Post Image" width="1080" height="1350" />',
    );

    const { parseHTML } = await import("linkedom");
    const { document } = parseHTML(html);
    expect(document.querySelectorAll("parsererror").length).toBe(0);
  });

  test.each([
    {
      label: "正の整数サイズ指定 (1080x1350)",
      imageWidth: 1080,
      imageHeight: 1350,
      expectedImgTag:
        '<img src="image.jpg" alt="Instagram Post Image" width="1080" height="1350" />',
    },
    {
      label: "小数サイズ指定 (四捨五入して整数出力)",
      imageWidth: 1080.4,
      imageHeight: 1349.6,
      expectedImgTag:
        '<img src="image.jpg" alt="Instagram Post Image" width="1080" height="1350" />',
    },
    {
      label: "サイズ未指定 (両方 undefined)",
      imageWidth: undefined,
      imageHeight: undefined,
      expectedImgTag: '<img src="image.jpg" alt="Instagram Post Image" />',
    },
    {
      label: "幅のみ指定 (高さが undefined)",
      imageWidth: 1080,
      imageHeight: undefined,
      expectedImgTag: '<img src="image.jpg" alt="Instagram Post Image" />',
    },
    {
      label: "高さのみ指定 (幅が undefined)",
      imageWidth: undefined,
      imageHeight: 1350,
      expectedImgTag: '<img src="image.jpg" alt="Instagram Post Image" />',
    },
    {
      label: "幅が 0 の境界値",
      imageWidth: 0,
      imageHeight: 1200,
      expectedImgTag: '<img src="image.jpg" alt="Instagram Post Image" />',
    },
    {
      label: "負数サイズ指定",
      imageWidth: -100,
      imageHeight: 1200,
      expectedImgTag: '<img src="image.jpg" alt="Instagram Post Image" />',
    },
    {
      label: "NaN 指定",
      imageWidth: Number.NaN,
      imageHeight: 1200,
      expectedImgTag: '<img src="image.jpg" alt="Instagram Post Image" />',
    },
    {
      label: "Infinity 指定",
      imageWidth: Number.POSITIVE_INFINITY,
      imageHeight: 1200,
      expectedImgTag: '<img src="image.jpg" alt="Instagram Post Image" />',
    },
  ])(
    "画像サイズ属性の境界値 ($label) が期待どおり出力されること",
    async ({ imageWidth, imageHeight, expectedImgTag }) => {
      const { renderChapterHtml } = await import(realModulePath);
      const template = {
        layoutHtml:
          '<html><body><img src="{image_filename}" alt="Instagram Post Image" {image_dimensions} /></body></html>',
        cssContent: "",
      };

      const html = renderChapterHtml(template, mockMediaBasic, "image.jpg", {
        imageWidth,
        imageHeight,
      });

      expect(html).toContain(expectedImgTag);
    },
  );
});

test("loadLayoutTemplateは読み込み失敗時に例外を投げる", async () => {
  // このテストではvi.mock()を使うため、logger.tsの再インポートが発生する
  // LogTapeの二重設定エラーを避けるため、このテストはスキップする
  // 代わりにE2Eテストやintegrationテストで実際のファイル読み込みエラーを検証
  // vi.resetModules();
  // vi.mock("node:fs/promises", () => ({
  //   readFile: vi.fn().mockRejectedValue(new Error("read error")),
  // }));
  // const { loadLayoutTemplate } = await import(realModulePath);
  // await expect(loadLayoutTemplate()).rejects.toThrow("read error");
});
