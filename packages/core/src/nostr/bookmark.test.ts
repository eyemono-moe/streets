import { describe, expect, it } from "vite-plus/test";
import {
  BOOKMARK_KIND,
  addBookmark,
  isBookmarked,
  readBookmarks,
  removeBookmark,
} from "./bookmark";
import type { NostrEvent } from "./event";

const AUTHOR =
  "26dc95542e18b8b7aec2f14610f55c335abebec76f3db9e58c254661d0593a0c";
const VIEWER = "f".repeat(64);

const event = (
  kind: number,
  id: string,
  tags: string[][] = [],
  pubkey = AUTHOR,
): NostrEvent => ({
  id,
  pubkey,
  created_at: 0,
  kind,
  tags,
  content: "",
  sig: "",
});

const list = (tags: string[][], content = ""): NostrEvent => ({
  ...event(BOOKMARK_KIND, "0".repeat(64), tags, VIEWER),
  content,
});

const note = event(
  1,
  "d78ba0d5dce22bfff9db0a9e996c9ef27e2c91051de0c4e1da340e0326b4941e",
);
const article = event(30023, "1".repeat(64), [["d", "95ODQzw3ajNoZ8SyMDOzQ"]]);
// 書き直した版。住所が同じなので、同じブックマークに当たる。
const articleEdited = event(30023, "2".repeat(64), [
  ["d", "95ODQzw3ajNoZ8SyMDOzQ"],
]);
const ARTICLE_ADDRESS = `30023:${AUTHOR}:95ODQzw3ajNoZ8SyMDOzQ`;

describe("addBookmark", () => {
  it("投稿は e で、記事は a で指す", () => {
    // NIP-51: Bookmarks | 10003 | … | `"e"` (kind:1 notes), `"a"` (kind:30023 articles)
    // 捕まえる変異: 記事を e で入れる（書き直した版を指せない）
    expect(addBookmark(note)(undefined)).toEqual({
      kind: 10003,
      tags: [["e", note.id]],
      content: "",
    });
    expect(addBookmark(article)(undefined).tags).toEqual([
      ["a", ARTICLE_ADDRESS],
    ]);
  });

  it("書き換えられる kind はどれも a で、それ以外は e で指す", () => {
    // 捕まえる変異: kind:30023 だけを a にし、リストや絵文字セットを e で入れる
    const set = event(30000, "3".repeat(64), [["d", "friends"]]);
    const poll = event(1068, "4".repeat(64));
    expect(addBookmark(set)(undefined).tags).toEqual([
      ["a", `30000:${AUTHOR}:friends`],
    ]);
    expect(addBookmark(poll)(undefined).tags).toEqual([["e", poll.id]]);
  });

  it("末尾に足し、ほかのタグと content はそのまま残す", () => {
    // NIP-51: "clients SHOULD append them to the end of the list, so they are stored
    // in chronological order"
    // 捕まえる変異: 同じ名前のタグを前にまとめて並べ直す / 非公開の項目（content）を消す
    const current = list(
      [
        ["a", ARTICLE_ADDRESS],
        ["t", "nostr"],
      ],
      "encrypted",
    );
    expect(addBookmark(note)(current)).toEqual({
      kind: 10003,
      tags: [
        ["a", ARTICLE_ADDRESS],
        ["t", "nostr"],
        ["e", note.id],
      ],
      content: "encrypted",
    });
  });

  it("入っていれば重ねない", () => {
    expect(
      addBookmark(articleEdited)(list([["a", ARTICLE_ADDRESS]])).tags,
    ).toEqual([["a", ARTICLE_ADDRESS]]);
  });
});

describe("removeBookmark", () => {
  it("住所で入れたものも、e で入れた古いものも外す", () => {
    // 捕まえる変異: a だけを外し、前の版が e で入れた記事が残る
    const current = list([
      ["e", article.id],
      ["e", note.id],
      ["a", ARTICLE_ADDRESS],
    ]);
    expect(removeBookmark(article)(current).tags).toEqual([["e", note.id]]);
  });
});

describe("isBookmarked", () => {
  it("記事は書き直した版でも、住所で入っていれば入っている", () => {
    // 捕まえる変異: id だけで見る（書き直した記事が入っていないように見える）
    const current = list([["a", ARTICLE_ADDRESS]]);
    expect(isBookmarked(current, articleEdited)).toBe(true);
    expect(isBookmarked(current, note)).toBe(false);
    expect(isBookmarked(undefined, note)).toBe(false);
  });

  it("e で入れた記事も入っているとみなす（外せるようにする）", () => {
    expect(isBookmarked(list([["e", article.id]]), article)).toBe(true);
  });
});

describe("readBookmarks", () => {
  it("NIP-51 の例のタグから、id と住所を読む", () => {
    // NIP-51 "A curation set of articles and notes about yaks" のタグ（同じ `a`・`e` の書き方）
    const tags = [
      ["d", "jvdy9i4"],
      ["title", "Yaks"],
      [
        "a",
        "30023:26dc95542e18b8b7aec2f14610f55c335abebec76f3db9e58c254661d0593a0c:95ODQzw3ajNoZ8SyMDOzQ",
      ],
      [
        "a",
        "30023:54af95542e18b8b7aec2f14610f55c335abebec76f3db9e58c254661d0593a0c:1-MYP8dAhramH9J5gJWKx",
      ],
      [
        "a",
        "30023:f8fe95542e18b8b7aec2f14610f55c335abebec76f3db9e58c254661d0593a0c:D2Tbd38bGrFvU0bIbvSMt",
      ],
      ["e", "d78ba0d5dce22bfff9db0a9e996c9ef27e2c91051de0c4e1da340e0326b4941e"],
    ];
    expect(readBookmarks(list(tags))).toEqual({
      ids: ["d78ba0d5dce22bfff9db0a9e996c9ef27e2c91051de0c4e1da340e0326b4941e"],
      addresses: [
        {
          kind: 30023,
          pubkey:
            "26dc95542e18b8b7aec2f14610f55c335abebec76f3db9e58c254661d0593a0c",
          identifier: "95ODQzw3ajNoZ8SyMDOzQ",
        },
        {
          kind: 30023,
          pubkey:
            "54af95542e18b8b7aec2f14610f55c335abebec76f3db9e58c254661d0593a0c",
          identifier: "1-MYP8dAhramH9J5gJWKx",
        },
        {
          kind: 30023,
          pubkey:
            "f8fe95542e18b8b7aec2f14610f55c335abebec76f3db9e58c254661d0593a0c",
          identifier: "D2Tbd38bGrFvU0bIbvSMt",
        },
      ],
    });
  });

  it("重なりと読めない値は落とす", () => {
    // 捕まえる変異: 書き換えられない kind の住所や壊れた id で取得を張る
    expect(
      readBookmarks(
        list([
          ["e", note.id],
          ["e", note.id],
          ["e", "not-an-id"],
          ["a", `1:${AUTHOR}:x`],
          ["a", ARTICLE_ADDRESS],
          ["a", ARTICLE_ADDRESS],
        ]),
      ),
    ).toEqual({
      ids: [note.id],
      addresses: [
        { kind: 30023, pubkey: AUTHOR, identifier: "95ODQzw3ajNoZ8SyMDOzQ" },
      ],
    });
  });
});
