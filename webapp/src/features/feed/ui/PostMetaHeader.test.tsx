import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PostMetaHeader } from "./PostMetaHeader";

describe("投稿メタヘッダー (PostMetaHeader)", () => {
  it.each([
    {
      label: "外部リンク余白確保あり",
      reserveLinkSpace: true,
      shouldReservePadding: true,
    },
    {
      label: "外部リンク余白確保なし",
      reserveLinkSpace: false,
      shouldReservePadding: false,
    },
    {
      label: "reserveLinkSpace 未指定",
      reserveLinkSpace: undefined,
      shouldReservePadding: false,
    },
  ])(
    "$label のときに投稿日時と右余白クラスを正しく描画すること",
    ({ reserveLinkSpace, shouldReservePadding }) => {
      const html = renderToStaticMarkup(
        <PostMetaHeader
          formattedDate="2026/09/20 19:30"
          isoTimestamp="2026-09-20T10:30:00Z"
          reserveLinkSpace={reserveLinkSpace}
        />,
      );

      expect(html).toContain('dateTime="2026-09-20T10:30:00Z"');
      expect(html).toContain("2026/09/20 19:30");
      expect(html.startsWith("<span")).toBe(true);
      expect(html.includes("pr-16")).toBe(shouldReservePadding);
    },
  );
});
