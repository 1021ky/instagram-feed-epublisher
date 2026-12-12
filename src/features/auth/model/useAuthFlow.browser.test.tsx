import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

/** セッション状態・サインイン・サインアウトの遷移を検証するための Better Auth モック */
const authMocks = vi.hoisted(() => ({
  useSession: vi.fn(),
  signOut: vi.fn(),
  signInWithInstagram: vi.fn(),
}));

vi.mock("@/lib/auth-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth-client")>();
  return {
    ...actual,
    authClient: {
      ...actual.authClient,
      useSession: authMocks.useSession,
      signOut: authMocks.signOut,
    },
    signInWithInstagram: authMocks.signInWithInstagram,
  };
});

import { useAuthFlow } from "./useAuthFlow";

describe("認証フローフック (useAuthFlow)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.useSession.mockReturnValue({ data: null, isPending: false });
    authMocks.signOut.mockResolvedValue(undefined);
    authMocks.signInWithInstagram.mockResolvedValue(undefined);
  });

  it("ログイン失敗時にエラーコールバックへ通知しローディングを解除すること", async () => {
    authMocks.signInWithInstagram.mockRejectedValue(new Error("OAuth 認証エラー"));
    const onError = vi.fn();

    const { result, act } = await renderHook(() =>
      useAuthFlow({ onError, onResetDemo: vi.fn(), onLoggedOut: vi.fn() }),
    );

    await act(async () => {
      await result.current.handleLogin();
    });

    expect(onError).toHaveBeenLastCalledWith("OAuth 認証エラー");
    expect(result.current.loadingLogin).toBe(false);
  });

  it("デモモード中のログアウトは signOut を呼ばず onResetDemo を実行すること", async () => {
    const onResetDemo = vi.fn();
    const { result, act } = await renderHook(() =>
      useAuthFlow({ onError: vi.fn(), onResetDemo, onLoggedOut: vi.fn() }),
    );

    await act(() => {
      result.current.enterDemoMode();
    });
    expect(result.current.appMode).toBe("demo");

    await act(async () => {
      await result.current.handleLogout();
    });

    expect(authMocks.signOut).not.toHaveBeenCalled();
    expect(onResetDemo).toHaveBeenCalledTimes(1);
    expect(result.current.appMode).toBe("real");
  });

  it("通常ログアウト時に signOut と onLoggedOut を呼び、ログアウト通知のセットと解除ができること", async () => {
    authMocks.useSession.mockReturnValue({
      data: { user: { id: "u1", name: "alice", email: "alice@instagram.local" } },
      isPending: false,
    });
    const onLoggedOut = vi.fn();

    const { result, act } = await renderHook(() =>
      useAuthFlow({ onError: vi.fn(), onResetDemo: vi.fn(), onLoggedOut }),
    );

    await act(async () => {
      await result.current.handleLogout();
    });

    expect(authMocks.signOut).toHaveBeenCalledTimes(1);
    expect(onLoggedOut).toHaveBeenCalledTimes(1);
    expect(result.current.logoutNotice).toEqual({ username: "alice" });

    await act(() => {
      result.current.dismissLogoutNotice();
    });
    expect(result.current.logoutNotice).toBeNull();
  });
});
