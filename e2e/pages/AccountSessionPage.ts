/**
 * @file ログイン後のナビゲーションバー操作・ログアウト・退会確認モーダルおよびセッション維持検証の Page Object Model。
 */
import type { Locator, Page, Response } from "@playwright/test";

export class AccountSessionPage {
  readonly page: Page;
  readonly navbar: Locator;
  readonly logoutButton: Locator;
  readonly deleteAccountButton: Locator;
  readonly deletionDialog: Locator;
  readonly deletionDialogHeading: Locator;
  readonly confirmDeleteButton: Locator;
  readonly completeCloseButton: Locator;
  readonly logoutNoticeBanner: Locator;

  constructor(page: Page) {
    this.page = page;
    this.navbar = page.getByRole("navigation").filter({ hasText: "FeedsToBook" });
    this.logoutButton = this.navbar.getByRole("button", { name: "ログアウト" });
    this.deleteAccountButton = this.navbar.getByRole("button", { name: "退会して連携を解除" });
    this.deletionDialog = page.getByRole("dialog", {
      name: /FeedsToBook を退会しますか？|退会処理が完了しました/,
    });
    this.deletionDialogHeading = this.deletionDialog.getByRole("heading", { level: 2 });
    this.confirmDeleteButton = this.deletionDialog.getByRole("button", { name: "退会を実行する" });
    this.completeCloseButton = this.deletionDialog.getByRole("button", {
      name: "閉じる（トップページへ）",
    });
    this.logoutNoticeBanner = page
      .getByRole("status")
      .filter({ hasText: "FeedsToBook からログアウトしました" });
  }

  /**
   * ナビゲーションバーのログアウトボタンをクリックします。
   */
  async logout(): Promise<void> {
    await this.logoutButton.click();
  }

  /**
   * ナビゲーションバーの退会ボタンをクリックして確認モーダルを開きます。
   */
  async openDeleteModal(): Promise<void> {
    await this.deleteAccountButton.click();
  }

  /**
   * 退会確認モーダル内の実行ボタンをクリックします。
   */
  async confirmDelete(): Promise<void> {
    await this.confirmDeleteButton.click();
  }

  /**
   * 退会完了モーダルを閉じてトップページ（未ログイン状態）へ戻ります。
   */
  async closeCompletedModal(): Promise<void> {
    await this.completeCloseButton.click();
  }

  /**
   * 現在のページをリロードし、セッション Cookie の破棄が永続化されているかを検証できる状態にします。
   *
   * @returns リロード時のページレスポンス
   */
  async reload(): Promise<Response | null> {
    return this.page.reload();
  }
}
