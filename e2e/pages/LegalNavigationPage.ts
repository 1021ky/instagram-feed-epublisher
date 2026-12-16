/**
 * @file サイトフッターおよび法的情報ページ（プライバシーポリシー・利用規約・データ削除手順）間の遷移操作の Page Object Model。
 */
import type { Locator, Page, Response } from "@playwright/test";

export class LegalNavigationPage {
  readonly page: Page;
  readonly footer: Locator;
  readonly mainRegion: Locator;
  readonly heading: Locator;

  constructor(page: Page) {
    this.page = page;
    this.footer = page.getByRole("contentinfo");
    this.mainRegion = page.getByRole("main");
    this.heading = this.mainRegion.getByRole("heading", { level: 1 });
  }

  /**
   * 英語版プライバシーポリシー (`/privacy/en`) へ直接遷移します。
   *
   * @returns ナビゲーションのレスポンス
   */
  async gotoEnglishPrivacy(): Promise<Response | null> {
    return this.page.goto("/privacy/en");
  }

  /**
   * フッター内の指定名のリンクをクリックします。
   *
   * @param name - フッターリンクのアクセシブル名
   */
  async clickFooterLink(name: string): Promise<void> {
    await this.footer.getByRole("link", { name, exact: true }).click();
  }

  /**
   * メインコンテンツ領域内の指定名のリンクをクリックします。
   *
   * @param name - ページ内リンクのアクセシブル名
   */
  async clickPageLink(name: string): Promise<void> {
    await this.mainRegion.getByRole("link", { name, exact: true }).click();
  }
}
