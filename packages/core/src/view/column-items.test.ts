import { describe, expect, it } from "vite-plus/test";
import type { ColumnFacet } from "../deck/column-kinds";
import { DEFAULT_COLUMN_SHOW } from "../deck/deck";
import type { NostrEvent } from "../nostr/event";
import { visibleColumnItems } from "./column-items";

const ID = "a".repeat(64);

const event = (kind: number, tags: string[][] = []): NostrEvent => ({
  id: `${kind}${tags.length}`.padEnd(64, "0"),
  pubkey: "b".repeat(64),
  created_at: 0,
  kind,
  tags,
  content: "",
  sig: "",
});

const note = event(1);
const reply = event(1, [["e", ID, "", "root"]]);
const repost = event(6, [["e", ID]]);
const reaction = event(7, [["e", ID]]);
const quote = event(1, [["q", ID]]);
const replyWithQuote = event(1, [
  ["e", ID, "", "root"],
  ["q", "c".repeat(64)],
]);
const all = [note, reply, repost, reaction];
const ALL_FACETS: ColumnFacet[] = [
  "replies",
  "quotes",
  "mentions",
  "reposts",
  "reactions",
];

describe("visibleColumnItems", () => {
  it("既定では何も落とさない", () => {
    expect(visibleColumnItems(all, DEFAULT_COLUMN_SHOW, ALL_FACETS)).toEqual(
      all,
    );
  });

  it("引用を切ると、q タグを持つ kind:1 が落ちる", () => {
    // 捕まえる変異: 引用を返信と同じ扱いにする（返信を切ると引用まで消える）
    expect(
      visibleColumnItems(
        [note, quote],
        {
          ...DEFAULT_COLUMN_SHOW,
          quotes: false,
        },
        ALL_FACETS,
      ),
    ).toEqual([note]);
    expect(
      visibleColumnItems(
        [note, quote],
        {
          ...DEFAULT_COLUMN_SHOW,
          replies: false,
        },
        ALL_FACETS,
      ),
    ).toEqual([note, quote]);
  });

  it("コメント（kind:1111）は、親が id でなくても返信として間引く", () => {
    // 捕まえる変異: kind:1 以外を素通しする、または replyTarget で返信を判定する（記事へのコメントは小文字の e を持たない）
    const comment = event(1111, [
      ["A", `30023:${"b".repeat(64)}:x`],
      ["K", "30023"],
      ["a", `30023:${"b".repeat(64)}:x`],
      ["k", "30023"],
    ]);
    expect(
      visibleColumnItems(
        [note, comment],
        { ...DEFAULT_COLUMN_SHOW, replies: false },
        ALL_FACETS,
      ),
    ).toEqual([note]);
  });

  it("返信でもある引用は、返信の設定で決まる", () => {
    // 捕まえる変異: q タグを先に見る（返信を切っても会話が残り続ける）
    expect(
      visibleColumnItems(
        [replyWithQuote],
        {
          ...DEFAULT_COLUMN_SHOW,
          replies: false,
        },
        ALL_FACETS,
      ),
    ).toEqual([]);
    expect(
      visibleColumnItems(
        [replyWithQuote],
        {
          ...DEFAULT_COLUMN_SHOW,
          quotes: false,
        },
        ALL_FACETS,
      ),
    ).toEqual([replyWithQuote]);
  });

  it("返信を切ると、親を持つ kind:1 だけが落ちる", () => {
    // 捕まえる変異: kind:1 を丸ごと落とす（通常のノートまで消える）
    expect(
      visibleColumnItems(
        all,
        { ...DEFAULT_COLUMN_SHOW, replies: false },
        ALL_FACETS,
      ),
    ).toEqual([note, repost, reaction]);
  });

  it("リポストを切ると kind:6 と kind:16 が落ちる", () => {
    const generic = event(16, [["e", ID]]);
    expect(
      visibleColumnItems(
        [...all, generic],
        {
          ...DEFAULT_COLUMN_SHOW,
          reposts: false,
        },
        ALL_FACETS,
      ),
    ).toEqual([note, reply, reaction]);
  });

  it("リアクションを切ると kind:7 が落ちる", () => {
    expect(
      visibleColumnItems(
        all,
        { ...DEFAULT_COLUMN_SHOW, reactions: false },
        ALL_FACETS,
      ),
    ).toEqual([note, reply, repost]);
  });

  it("項目がそのカラムで意味を持たないときは間引かない", () => {
    // 捕まえる変異: facets を無視する（ホームで「メンション」を切ると普通の投稿が消える）
    expect(
      visibleColumnItems(
        [note, reply],
        { ...DEFAULT_COLUMN_SHOW, mentions: false },
        ["replies", "quotes"],
      ),
    ).toEqual([note, reply]);
  });
});

describe("visibleColumnItems（チャンネル）", () => {
  const chat = event(42, [["e", ID, "", "root"]]);

  it("chats を切るとチャンネルでの発言だけを落とす", () => {
    // 捕まえる変異: kind:42 を返信として扱い、replies で落とす
    expect(
      visibleColumnItems(
        [note, chat],
        { ...DEFAULT_COLUMN_SHOW, chats: false },
        ["replies", "chats"],
      ),
    ).toEqual([note]);
    expect(
      visibleColumnItems(
        [note, chat],
        { ...DEFAULT_COLUMN_SHOW, replies: false },
        ["replies", "chats"],
      ),
    ).toEqual([note, chat]);
  });
});

describe("visibleColumnItems（投票・画像と動画の投稿）", () => {
  const poll = event(1068);
  const picture = event(20);
  const video = event(21);
  const shortVideo = event(22);
  const items = [note, poll, picture, video, shortVideo];
  const facets: ColumnFacet[] = ["replies", "polls", "media"];

  it("polls を切ると投票だけを落とす", () => {
    // 捕まえる変異: 投票を落とさない / 画像の投稿まで落とす
    expect(
      visibleColumnItems(
        items,
        { ...DEFAULT_COLUMN_SHOW, polls: false },
        facets,
      ),
    ).toEqual([note, picture, video, shortVideo]);
  });

  it("media を切ると画像・動画の投稿だけを落とし、画像を添えた投稿は残す", () => {
    // 捕まえる変異: kind:21・22 を残す / kind:1 まで落とす
    expect(
      visibleColumnItems(
        items,
        { ...DEFAULT_COLUMN_SHOW, media: false },
        facets,
      ),
    ).toEqual([note, poll]);
  });

  it("項目を持たないカラムでは、切ってあっても落とさない", () => {
    // 捕まえる変異: 検索のように切り替えを出さないカラムで、保存された値が効く
    expect(
      visibleColumnItems(
        items,
        { ...DEFAULT_COLUMN_SHOW, polls: false, media: false },
        ["replies"],
      ),
    ).toEqual(items);
  });
});
