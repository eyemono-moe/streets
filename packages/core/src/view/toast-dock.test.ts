import { describe, expect, it } from "vite-plus/test";
import { type ToastObstacle, toastDock } from "./toast-dock";

const viewport = { width: 390, height: 800, visibleBottom: 800 };
const tabBar: ToastObstacle = {
  side: "above",
  rect: { left: 0, top: 744, bottom: 800 },
};
const composer: ToastObstacle = {
  side: "above",
  rect: { left: 0, top: 680, bottom: 744 },
};
const fab: ToastObstacle = {
  side: "beside",
  rect: { left: 318, top: 672, bottom: 728 },
};

describe("toastDock", () => {
  it("投稿ボタンがあれば、その左に下端を揃えて置く", () => {
    expect(toastDock([tabBar, fab], viewport)).toEqual({
      bottom: 72,
      right: 84,
    });
  });

  it("投稿ボタンが無ければ、下のバーの上に幅いっぱいで置く", () => {
    expect(toastDock([tabBar], viewport)).toEqual({ bottom: 68, right: 12 });
  });

  it("入力欄があれば、入力欄の上に置く", () => {
    expect(toastDock([tabBar, composer], viewport)).toEqual({
      bottom: 132,
      right: 12,
    });
  });

  it("避けるものが無ければ、画面の下端に置く", () => {
    expect(toastDock([], viewport)).toEqual({ bottom: 12, right: 12 });
  });

  it("キーボードが投稿ボタンを隠していれば、キーボードの上に幅いっぱいで置く", () => {
    expect(
      toastDock([tabBar, fab], { ...viewport, visibleBottom: 480 }),
    ).toEqual({ bottom: 332, right: 12 });
  });
});
