import { describe, expect, it } from "vite-plus/test";
import { MAX_EMBED_HEIGHT, embedHeightOf } from "./embed-message";

const message = (height: unknown) => ({ type: "streets-embed:height", height });

describe("embedHeightOf", () => {
  it("高さを読み、端数は切り上げる（下の線が切れないように）", () => {
    expect(embedHeightOf(message(120))).toBe(120);
    expect(embedHeightOf(message(120.2))).toBe(121);
  });

  it("大きすぎる高さで、貼った先のページを押し流させない", () => {
    expect(embedHeightOf(message(1e9))).toBe(MAX_EMBED_HEIGHT);
  });

  it.each([
    ["0", message(0)],
    ["負の数", message(-1)],
    ["数でない", message("120px")],
    ["NaN", message(Number.NaN)],
    ["ほかの知らせ", { type: "setHeight", height: 120 }],
    ["文字列", "streets-embed:height"],
    ["null", null],
  ])("%s は読まない", (_, data) => {
    expect(embedHeightOf(data)).toBeUndefined();
  });
});
