/**
 * @file Step 2: 投稿確認・選択リストおよびカルーセル・並び順操作の Page Object Model。
 */
import type { Locator, Page } from "@playwright/test";

export class PostListPage {
  readonly page: Page;
  readonly section: Locator;
  readonly sortOrderGroup: Locator;
  readonly sortAscButton: Locator;
  readonly sortDescButton: Locator;
  readonly deselectAllButton: Locator;
  readonly postCards: Locator;
  readonly carouselSelectionGroup: Locator;
  readonly carouselCountLabel: Locator;
  readonly chapterTitleInput: Locator;
  readonly chapterTitleError: Locator;
  readonly chapterTitleWarning: Locator;
  readonly resetChapterTitleButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.section = page.getByRole("region", { name: "投稿確認・選択リスト" });
    this.sortOrderGroup = this.section.getByRole("group", { name: "投稿の並び順" });
    this.sortAscButton = this.sortOrderGroup.getByRole("button", { name: "古い順（おすすめ）" });
    this.sortDescButton = this.sortOrderGroup.getByRole("button", { name: "新しい順" });
    this.deselectAllButton = this.section.getByRole("button", { name: "選択解除" });
    this.postCards = this.section.getByRole("article");
    this.carouselSelectionGroup = this.section.getByRole("group", {
      name: "カルーセル画像の収録選択",
    });
    this.carouselCountLabel = this.section.getByText(/収録する写真を選択/);
    this.chapterTitleInput = this.section.getByLabel(/各ページのタイトル/);
    this.chapterTitleError = this.section.getByRole("alert");
    this.chapterTitleWarning = this.section.getByRole("status");
    this.resetChapterTitleButton = this.section.getByRole("button", { name: "デフォルトに戻す" });
  }

  /**
   * 表示されている先頭投稿の Locator を返します。
   */
  get firstPostCard(): Locator {
    return this.postCards.first();
  }

  /**
   * 並び順を「古い順（おすすめ）」に切り替えます。
   */
  async selectOldestFirst(): Promise<void> {
    await this.sortAscButton.click();
  }

  /**
   * 並び順を「新しい順」に切り替えます。
   */
  async selectNewestFirst(): Promise<void> {
    await this.sortDescButton.click();
  }

  /**
   * すべての投稿の選択を解除します。
   */
  async deselectAll(): Promise<void> {
    await this.deselectAllButton.click();
  }

  /**
   * 指定番目（0始まり）の投稿カードの収録チェックボックスを返します。
   *
   * @param indexZeroBased - 0始まりの投稿カードインデックス
   * @returns 投稿収録用のチェックボックス Locator
   */
  getPostCheckbox(indexZeroBased: number): Locator {
    return this.postCards
      .nth(indexZeroBased)
      .getByRole("checkbox", { name: /この投稿をEPUBに収録|この投稿をEPUBから除外/ });
  }

  /**
   * 指定番目（0始まり）の投稿カードの収録状態を切り替えます。
   *
   * @param indexZeroBased - 0始まりの投稿カードインデックス
   */
  async togglePostAt(indexZeroBased: number): Promise<void> {
    await this.getPostCheckbox(indexZeroBased).click();
  }

  /**
   * 先頭カルーセル内の指定番目（1始まり）の子画像チェックボックスを返します。
   */
  getCarouselChildCheckbox(indexOneBased: number): Locator {
    return this.carouselSelectionGroup
      .first()
      .getByRole("checkbox", { name: new RegExp(`^画像 ${indexOneBased} を`) });
  }

  /**
   * 先頭カルーセル内の指定番目（1始まり）の子画像選択を切り替えます。
   */
  async toggleCarouselChild(indexOneBased: number): Promise<void> {
    await this.getCarouselChildCheckbox(indexOneBased).click();
  }

  /**
   * 各ページのタイトルテンプレート入力欄へ指定文字列を入力します。
   */
  async fillChapterTitle(template: string): Promise<void> {
    await this.chapterTitleInput.fill(template);
  }

  /**
   * 各ページのタイトルをデフォルト形式へ戻します。
   */
  async resetChapterTitle(): Promise<void> {
    await this.resetChapterTitleButton.click();
  }
}
