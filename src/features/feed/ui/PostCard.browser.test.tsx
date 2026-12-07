import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { PostCardViewModel } from "../model/post-presenter";
import { PostCard } from "./PostCard";

/** 実ブラウザ上で外部通信を起こさず即座に読み込み完了させるためのダミーSVG画像Data URL */
const mockImageUrl =
  "data:image/svg+xml;charset=UTF-8,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E";

/** 3枚カルーセル（2枚目のみ未選択）・外部リンク付きの投稿カード基準テストデータ */
const baseViewModel: PostCardViewModel = {
  id: "post-1",
  selected: true,
  thumbnailUrl: mockImageUrl,
  formattedDate: "2026/09/20 19:30",
  isoTimestamp: "2026-09-20T10:30:00Z",
  caption: "カルーセル付き投稿のテスト",
  permalink: "https://instagram.com/p/sample123",
  likeCount: 125,
  carouselPhotos: [
    { id: "c1", url: mockImageUrl, selected: true },
    { id: "c2", url: mockImageUrl, selected: false },
    { id: "c3", url: mockImageUrl, selected: true },
  ],
};

describe("投稿カードのクリック・イベント伝播制御 (PostCard)", () => {
  it.each([
    {
      label: "キャプション本文",
      clickTarget: async (screen: Awaited<ReturnType<typeof render>>) => {
        await screen.getByText("カルーセル付き投稿のテスト").click();
      },
    },
    {
      label: "サムネイル画像",
      clickTarget: async (screen: Awaited<ReturnType<typeof render>>) => {
        await screen.getByRole("img", { name: "カルーセル付き投稿のテスト" }).click();
      },
    },
    {
      label: "投稿日時ヘッダー",
      clickTarget: async (screen: Awaited<ReturnType<typeof render>>) => {
        await screen.getByText("2026/09/20 19:30").click();
      },
    },
    {
      label: "収録ステータスフッター",
      clickTarget: async (screen: Awaited<ReturnType<typeof render>>) => {
        await screen.getByText("収録対象").click();
      },
    },
    {
      label: "単一 label コンテナ（サムネイルと本文の余白領域）",
      clickTarget: async (screen: Awaited<ReturnType<typeof render>>) => {
        const labels = screen.container.querySelectorAll("label");
        expect(labels).toHaveLength(1);
        expect(labels[0]?.hasAttribute("aria-label")).toBe(false);
        (labels[0] as HTMLElement).click();
      },
    },
  ])("$label をクリックすると onToggleSelect が 1 回呼ばれること", async ({ clickTarget }) => {
    const onToggleSelect = vi.fn();
    const screen = await render(
      <PostCard post={baseViewModel} onToggleSelect={onToggleSelect} index={1} />,
    );

    await clickTarget(screen);
    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith("post-1");
  });

  it("チェックボックスをクリックしても親カードへ二重伝播せず、44px 以上のタップ領域を持つこと", async () => {
    const onToggleSelect = vi.fn();
    const screen = await render(
      <PostCard post={baseViewModel} onToggleSelect={onToggleSelect} index={1} />,
    );

    const checkbox = screen.getByRole("checkbox", { name: "この投稿をEPUBから除外" });
    const rect = checkbox.element().getBoundingClientRect();
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);

    await checkbox.click();
    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith("post-1");
  });

  it.each([
    { label: "Space キー", key: " " },
    { label: "Enter キー", key: "{Enter}" },
  ])(
    "チェックボックスへフォーカスした状態で $label を押下すると onToggleSelect が 1 回呼ばれること",
    async ({ key }) => {
      const onToggleSelect = vi.fn();
      const screen = await render(
        <PostCard post={baseViewModel} onToggleSelect={onToggleSelect} index={1} />,
      );

      const checkbox = screen.getByRole("checkbox", { name: "この投稿をEPUBから除外" });
      (checkbox.element() as HTMLElement).focus();
      await userEvent.keyboard(key);

      expect(onToggleSelect).toHaveBeenCalledTimes(1);
      expect(onToggleSelect).toHaveBeenCalledWith("post-1");
    },
  );

  it("元投稿への外部リンクは 44px 以上のタップ領域を持ち、クリックしても親カードの選択状態が切り替わらないこと", async () => {
    const onToggleSelect = vi.fn();
    const screen = await render(
      <PostCard post={baseViewModel} onToggleSelect={onToggleSelect} index={1} />,
    );

    const externalLink = screen.getByRole("link", { name: "Instagramで元の投稿を開く" });
    const rect = externalLink.element().getBoundingClientRect();
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
    externalLink.element().addEventListener("click", (event) => event.preventDefault());

    await externalLink.click();
    expect(onToggleSelect).not.toHaveBeenCalled();
  });

  it("カルーセル子画像をクリックしても親カードへ伝播せず onToggleChildSelect のみ呼ばれること", async () => {
    const onToggleSelect = vi.fn();
    const onToggleChildSelect = vi.fn();
    const screen = await render(
      <PostCard
        post={baseViewModel}
        onToggleSelect={onToggleSelect}
        onToggleChildSelect={onToggleChildSelect}
        index={1}
      />,
    );

    const secondPhotoCheckbox = screen.getByRole("checkbox", { name: "画像 2 をEPUBに収録" });
    const rect = secondPhotoCheckbox.element().getBoundingClientRect();
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);

    await secondPhotoCheckbox.click();
    expect(onToggleChildSelect).toHaveBeenCalledTimes(1);
    expect(onToggleChildSelect).toHaveBeenCalledWith("post-1", "c2");
    expect(onToggleSelect).not.toHaveBeenCalled();
  });

  it("カルーセル領域のラベル部分をクリックしても親カードの選択状態が切り替わらないこと", async () => {
    const onToggleSelect = vi.fn();
    const screen = await render(
      <PostCard post={baseViewModel} onToggleSelect={onToggleSelect} index={1} />,
    );

    await screen.getByText("収録する写真を選択（2/3枚）").click();
    expect(onToggleSelect).not.toHaveBeenCalled();
  });
});
