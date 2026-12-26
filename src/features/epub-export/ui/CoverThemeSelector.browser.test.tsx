import { useState } from "react";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { CoverSelectionMode, CoverThemeId } from "@/types/ui";
import { CoverThemeSelector } from "./CoverThemeSelector";

/**
 * 選択状態の切替と矢印キー移動を実ブラウザ上で検証するためのステート付きラッパー。
 */
function StatefulCoverThemeSelector({ initialTheme = "navy" }: { initialTheme?: CoverThemeId }) {
  const [selectedTheme, setSelectedTheme] = useState<CoverThemeId>(initialTheme);
  const [coverMode, setCoverMode] = useState<CoverSelectionMode>("theme");

  return (
    <CoverThemeSelector
      selectedTheme={selectedTheme}
      coverMode={coverMode}
      onChange={(themeId) => {
        setCoverMode("theme");
        setSelectedTheme(themeId);
      }}
      onSelectCustom={() => setCoverMode("custom")}
    />
  );
}

describe("表紙テーマセレクターの操作 (CoverThemeSelector)", () => {
  it("クリックで別の表紙テーマおよびカスタム画像へ選択を切り替えられること", async () => {
    const screen = await render(<StatefulCoverThemeSelector initialTheme="navy" />);
    const group = screen.getByRole("group", { name: "表紙テーマ" });

    await group.getByRole("radio", { name: /アイボリー/ }).click();

    await expect
      .element(group.getByRole("radio", { checked: true }))
      .toHaveAttribute("data-theme-id", "ivory");

    await group.getByRole("radio", { name: /カスタム画像/ }).click();
    await expect
      .element(group.getByRole("radio", { checked: true }))
      .toHaveAttribute("data-theme-id", "custom");
  });

  it("左右矢印キーで先頭と末尾（カスタム画像）を含めて循環選択しフォーカスも追従すること", async () => {
    const screen = await render(<StatefulCoverThemeSelector initialTheme="navy" />);
    const group = screen.getByRole("group", { name: "表紙テーマ" });

    await group.getByRole("radio", { checked: true }).click();
    await userEvent.keyboard("{ArrowRight}");

    const slateRadio = group.getByRole("radio", { checked: true });
    await expect.element(slateRadio).toHaveAttribute("data-theme-id", "slate");
    await expect.element(slateRadio).toHaveFocus();

    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.keyboard("{ArrowLeft}");

    const customRadio = group.getByRole("radio", { checked: true });
    await expect.element(customRadio).toHaveAttribute("data-theme-id", "custom");
    await expect.element(customRadio).toHaveFocus();
  });
});
