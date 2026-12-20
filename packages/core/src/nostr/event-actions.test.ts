import { describe, expect, it } from "vite-plus/test";
import type { NostrEvent } from "./event";
import { canBookmark, canPin, canReply } from "./event-actions";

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

  it("ブックマークは、書き換えられない kind を入れ、記事やリストは入れない", () => {
    // NIP-51: Bookmarks (kind:10003) — "kind:1 notes" を "e"、"kind:30023 articles" を "a" で指す。
    // 捕まえる変異: 記事やリストを `e` タグで入れる（書き直した版を指せない）
    expect(canBookmark(of(1068))).toBe(true);
    expect(canBookmark(of(20))).toBe(true);
    expect(canBookmark(of(30023))).toBe(false);
    expect(canBookmark(of(30000))).toBe(false);
  });
});
