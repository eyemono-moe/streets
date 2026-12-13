import { describe, expect, it } from "vite-plus/test";
import {
  loadUserCardHover,
  saveUserCardHover,
} from "./user-card-hover-setting";

describe("名前やアイコンに触れたときに名刺を出す設定", () => {
  it("保存していなければ出す", () => {
    expect(loadUserCardHover(null)).toBe(true);
  });

  it("読めない値は出す（既定に倒す）", () => {
    expect(loadUserCardHover("よくわからない値")).toBe(true);
  });

  it("保存した値は読み戻せる", () => {
    expect(loadUserCardHover(saveUserCardHover(true))).toBe(true);
    expect(loadUserCardHover(saveUserCardHover(false))).toBe(false);
  });
});
