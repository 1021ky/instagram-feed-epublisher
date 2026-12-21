import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COVER_THEMES } from "@/lib/epub";
import type { CoverThemeId } from "@/types/ui";
import { CoverThemeSelector } from "./CoverThemeSelector";

describe("表紙テーマセレクター (CoverThemeSelector)", () => {
  it("全 5 種類の表紙テーマと 6 枠目のカスタム画像オプションがラジオボタングループとして描画されること", () => {
    const html = renderToStaticMarkup(
      <CoverThemeSelector selectedTheme="navy" onChange={() => undefined} />,
    );

    expect(html).toContain("<fieldset");
    expect(html).toContain('<legend class="sr-only">表紙テーマ</legend>');
    for (const theme of COVER_THEMES) {
      expect(html).toContain(theme.name);
      expect(html).toContain(theme.description);
    }
    expect(html).toContain("カスタム画像");
    expect(html).toContain('data-theme-id="custom"');
  });

  it("カスタム画像モード選択時はカスタム画像ラジオのみ checked になること", () => {
    const html = renderToStaticMarkup(
      <CoverThemeSelector
        selectedTheme="navy"
        coverMode="custom"
        onChange={() => undefined}
        onSelectCustom={() => undefined}
      />,
    );

    expect(html).toContain('data-theme-id="custom" name="cover-theme" checked="" value="custom"');
    expect(html).not.toContain('data-theme-id="navy" name="cover-theme" checked=""');
  });

  it.each([
    { themeId: "navy" as CoverThemeId, label: "濃紺: チャレンジ" },
    { themeId: "slate" as CoverThemeId, label: "スレート: モダン" },
    { themeId: "ivory" as CoverThemeId, label: "アイボリー: エディトリアル" },
    { themeId: "white" as CoverThemeId, label: "白: ミニマル" },
    { themeId: "purple" as CoverThemeId, label: "紫: ダーク" },
  ])(
    "選択中のテーマ ($label / $themeId) が checked のラジオ入力として描画されること",
    ({ themeId }) => {
      const html = renderToStaticMarkup(
        <CoverThemeSelector selectedTheme={themeId} onChange={() => undefined} />,
      );

      expect(html).toContain(`data-theme-id="${themeId}"`);
      expect(html).toContain(
        `data-theme-id="${themeId}" name="cover-theme" checked="" value="${themeId}"`,
      );
    },
  );
});
