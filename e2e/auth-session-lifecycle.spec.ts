/**
 * @file ログイン後のログアウトおよび退会（Cookie 破棄）フローの実サーバー動作を検証する E2E テスト。
 */
import { expect, test } from "./fixtures/test";

test.describe("認証セッションの終了（ログアウト・退会）", () => {
  test("ログイン後にログアウトすると通知バナー付きの未ログイン画面へ戻り、リロード後も未ログイン状態が維持されること", async ({
    topLoginPage,
    feedFilterPage,
    accountSessionPage,
  }) => {
    await topLoginPage.goto();
    await topLoginPage.loginWithInstagram();

    await expect(feedFilterPage.filterSection).toBeVisible();
    await expect(accountSessionPage.navbar).toContainText("@e2e_creator");

    await accountSessionPage.logout();

    await expect(accountSessionPage.logoutNoticeBanner).toBeVisible();
    await expect(accountSessionPage.logoutNoticeBanner).toContainText("@e2e_creator");
    await expect(topLoginPage.ssoLoginButton).toBeVisible();
    await expect(feedFilterPage.filterSection).toBeHidden();

    // セッション Cookie が実際に破棄されていることをリロードで確認する
    await accountSessionPage.reload();
    await expect(topLoginPage.ssoLoginButton).toBeVisible();
    await expect(feedFilterPage.filterSection).toBeHidden();
  });

  test("ログイン後に退会を実行すると完了案内を経て未ログイン画面へ戻り、リロード後もセッションが破棄されていること", async ({
    topLoginPage,
    feedFilterPage,
    accountSessionPage,
  }) => {
    await topLoginPage.goto();
    await topLoginPage.loginWithInstagram();

    await expect(feedFilterPage.filterSection).toBeVisible();

    await accountSessionPage.openDeleteModal();
    await expect(accountSessionPage.deletionDialog).toBeVisible();
    await expect(accountSessionPage.deletionDialogHeading).toHaveText(
      "FeedsToBook を退会しますか？",
    );

    await accountSessionPage.confirmDelete();
    await expect(accountSessionPage.deletionDialogHeading).toHaveText("退会処理が完了しました");

    await accountSessionPage.closeCompletedModal();
    await expect(accountSessionPage.deletionDialog).toBeHidden();
    await expect(topLoginPage.ssoLoginButton).toBeVisible();
    await expect(feedFilterPage.filterSection).toBeHidden();

    // POST /api/user/delete により認証 Cookie が破棄されていることをリロードで確認する
    await accountSessionPage.reload();
    await expect(topLoginPage.ssoLoginButton).toBeVisible();
    await expect(feedFilterPage.filterSection).toBeHidden();
  });
});
