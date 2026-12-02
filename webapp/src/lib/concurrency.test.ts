/**
 * @file 同時実行数制限付き並列マップユーティリティの単体テスト。
 */
import { describe, expect, it, vi } from "vitest";
import { mapWithConcurrency } from "./concurrency";

/**
 * テスト用の非同期遅延ヘルパー。
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

describe("同時実行数制限付き並列マップ (mapWithConcurrency)", () => {
  it("空配列を受け取った場合は処理を実行せず空配列を返す", async () => {
    const mapper = vi.fn(async (value: number) => value * 2);

    const result = await mapWithConcurrency([], 5, mapper);

    expect(result).toEqual([]);
    expect(mapper).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "要素数が同時実行上限未満 (3件 / 上限5)",
      itemCount: 3,
      concurrency: 5,
      expectedMaxInFlight: 3,
    },
    {
      label: "要素数が同時実行上限と同数 (5件 / 上限5)",
      itemCount: 5,
      concurrency: 5,
      expectedMaxInFlight: 5,
    },
    {
      label: "要素数が同時実行上限を超過 (12件 / 上限5)",
      itemCount: 12,
      concurrency: 5,
      expectedMaxInFlight: 5,
    },
    {
      label: "同時実行上限が1 (直列実行相当・4件 / 上限1)",
      itemCount: 4,
      concurrency: 1,
      expectedMaxInFlight: 1,
    },
  ])(
    "$label の場合に同時実行数の最大値が $expectedMaxInFlight となり全件を順序どおり返す",
    async ({ itemCount, concurrency, expectedMaxInFlight }) => {
      const items = Array.from({ length: itemCount }, (_, index) => index + 1);
      let inFlight = 0;
      let maxInFlight = 0;

      const result = await mapWithConcurrency(items, concurrency, async (item, index) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await delay(15);
        inFlight -= 1;
        return `${index}:${item * 10}`;
      });

      expect(maxInFlight).toBe(expectedMaxInFlight);
      expect(result).toEqual(items.map((item, index) => `${index}:${item * 10}`));
    },
  );

  it("後続要素ほど早く完了する非同期処理でも入力配列と同じ順序で結果を返す", async () => {
    /** 要素インデックスと意図的に逆転させた完了待ち時間（ms） */
    const inputs = [
      { id: "first", waitMs: 45 },
      { id: "second", waitMs: 30 },
      { id: "third", waitMs: 15 },
      { id: "fourth", waitMs: 5 },
      { id: "fifth", waitMs: 25 },
      { id: "sixth", waitMs: 1 },
    ];
    const completedOrder: string[] = [];

    const result = await mapWithConcurrency(inputs, 3, async (entry) => {
      await delay(entry.waitMs);
      completedOrder.push(entry.id);
      return entry.id;
    });

    expect(completedOrder).not.toEqual(inputs.map((entry) => entry.id));
    expect(result).toEqual(["first", "second", "third", "fourth", "fifth", "sixth"]);
  });

  it.each([
    { label: "ゼロ (0)", concurrency: 0 },
    { label: "負数 (-2)", concurrency: -2 },
    { label: "小数 (2.5)", concurrency: 2.5 },
    { label: "非数 (NaN)", concurrency: Number.NaN },
    { label: "無限大 (Infinity)", concurrency: Number.POSITIVE_INFINITY },
  ])(
    "同時実行上限に不正な値 ($label) が指定された場合に RangeError を送出する",
    async ({ concurrency }) => {
      const mapper = vi.fn(async (value: number) => value);

      await expect(mapWithConcurrency([1, 2], concurrency, mapper)).rejects.toThrow(RangeError);
      expect(mapper).not.toHaveBeenCalled();
    },
  );

  it("処理途中でエラーが発生した場合に未着手タスクの起動を打ち切る", async () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const startedItems: number[] = [];

    await expect(
      mapWithConcurrency(items, 2, async (item) => {
        startedItems.push(item);
        if (item === 2) {
          await delay(5);
          throw new Error("item 2 failed");
        }
        await delay(30);
        return item;
      }),
    ).rejects.toThrow("item 2 failed");

    expect(startedItems).toEqual([1, 2]);
  });

  it("エラー発生時に既に実行中のタスクが完了してから最初のエラーを送出する", async () => {
    let runningTaskFinished = false;

    await expect(
      mapWithConcurrency([1, 2, 3], 2, async (item) => {
        if (item === 1) {
          await delay(35);
          runningTaskFinished = true;
          return item;
        }
        if (item === 2) {
          await delay(5);
          throw new Error("first failure");
        }
        return item;
      }),
    ).rejects.toThrow("first failure");

    expect(runningTaskFinished).toBe(true);
  });

  it("複数の並列タスクが連続して失敗した場合でも最初に発生したエラーを送出する", async () => {
    await expect(
      mapWithConcurrency([1, 2, 3], 3, async (item) => {
        if (item === 1) {
          await delay(30);
          throw new Error("later failure");
        }
        if (item === 2) {
          await delay(5);
          throw new Error("earliest failure");
        }
        await delay(20);
        return item;
      }),
    ).rejects.toThrow("earliest failure");
  });
});
