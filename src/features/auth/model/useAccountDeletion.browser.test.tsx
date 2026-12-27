import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { mswWorker } from "../../../../test-fakes/msw/browser";

/** 退会処理時のクライアント側 signOut 呼び出しを検証するための Better Auth モック */
const authMocks = vi.hoisted(() => ({
  signOut: vi.fn(),
}));

vi.mock("@/lib/auth-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth-client")>();
  return {
    ...actual,
    authClient: {
      ...actual.authClient,
      signOut: authMocks.signOut,
    },
  };
});

import { useAccountDeletion } from "./useAccountDeletion";

describe("退会フローフック (useAccountDeletion)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.signOut.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("API 失敗時はエラーを保持して confirm ステップに留まり、再実行成功で completed へ遷移すること", async () => {
    let attempt = 0;
    mswWorker.use(
      http.post("/api/user/delete", () => {
        attempt += 1;
        if (attempt === 1) {
          return HttpResponse.json({ error: "セッション破棄に失敗しました" }, { status: 500 });
        }
        return HttpResponse.json({ ok: true });
      }),
    );

    const onDeleted = vi.fn();
    const onNavigateHome = vi.fn();
    const { result, act } = await renderHook(() =>
      useAccountDeletion({ onDeleted, onNavigateHome }),
    );

    await act(() => {
      result.current.openModal();
    });
    expect(result.current.isOpen).toBe(true);

    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(result.current.error).toBe("セッション破棄に失敗しました");
    expect(result.current.step).toBe("confirm");
    expect(onDeleted).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(result.current.step).toBe("completed");
    expect(result.current.error).toBeNull();
    expect(authMocks.signOut).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledTimes(1);

    await act(() => {
      result.current.completeClose();
    });
    expect(result.current.isOpen).toBe(false);
    expect(onNavigateHome).toHaveBeenCalledTimes(1);
  });
});
