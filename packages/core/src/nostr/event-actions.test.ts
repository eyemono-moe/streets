import { describe, expect, it } from "vite-plus/test";
import type { NostrEvent } from "./event";
import { canBookmark, canPin, canReply, canRespond } from "./event-actions";

const of = (kind: number) => ({ kind }) as NostrEvent;

describe("canReply", () => {
  it("kind:42 は返信を差し替えられるときだけ出す", () => {
    expect(canReply(of(42), { custom: false })).toBe(false);
    expect(canReply(of(42), { custom: true })).toBe(true);
  });

  it("kind:42 以外は、差し替えの有無によらず出す", () => {
    expect(canReply(of(1), { custom: false })).toBe(true);
    expect(canReply(of(30023), { custom: false })).toBe(true);
  });
});

describe("canRespond", () => {
  it("作者が送った人ではない Zap の受領には、返信もリアクションも出さない", () => {
    expect(canRespond(of(9735))).toBe(false);
    expect(canReply(of(9735), { custom: false })).toBe(false);
    expect(canReply(of(9735), { custom: true })).toBe(false);
  });

  it("人が書いたものには出す", () => {
    for (const kind of [1, 42, 1068, 30023]) {
      expect(canRespond(of(kind))).toBe(true);
    }
  });
});

describe("canBookmark / canPin", () => {
  it("kind:42 はブックマークにもピン留めにも入れない", () => {
    expect(canBookmark(of(42))).toBe(false);
    expect(canPin(of(42))).toBe(false);
  });

  it("kind:1 は両方入れる", () => {
    expect(canBookmark(of(1))).toBe(true);
    expect(canPin(of(1))).toBe(true);
  });

  it("ピン留めは kind:1 だけ", () => {
    expect(canPin(of(1068))).toBe(false);
    expect(canPin(of(30023))).toBe(false);
  });

  it("ブックマークは kind:42 以外を、kind によらず入れる", () => {
    // 捕まえる変異: 記事・リスト・投票などを入れられない
    for (const kind of [1068, 20, 30023, 30000, 30030]) {
      expect(canBookmark(of(kind))).toBe(true);
    }
  });
});
