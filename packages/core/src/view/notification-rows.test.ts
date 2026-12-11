import { describe, expect, it } from "vite-plus/test";
import type { NostrEvent } from "../nostr/event";
import {
  actionRowsByTarget,
  actionTarget,
  groupActors,
  groupReactionContents,
  notificationRows,
  rowAuthor,
} from "./notification-rows";

const hex = (seed: string) => seed.repeat(64).slice(0, 64);

// 並べる順（新しい順）は呼ぶ順で決める。id は連番で衝突させない。
let serial = 0;
const event = (
  kind: number,
  pubkey: string,
  tags: string[][],
  content = "",
): NostrEvent => {
  serial += 1;
  return {
    id: serial.toString(16).padStart(64, "0"),
    pubkey: hex(pubkey),
    created_at: 1_720_000_000 - serial,
    kind,
    tags,
    content,
    sig: "",
  };
};

const noteA = hex("a");
const noteB = hex("b");
const reaction = (pubkey: string, target: string, content = "+") =>
  event(
    7,
    pubkey,
    [
      ["e", target],
      ["p", hex("f")],
    ],
    content,
  );
const repost = (pubkey: string, target: string) =>
  event(6, pubkey, [
    ["e", target],
    ["p", hex("f")],
  ]);
const reply = (pubkey: string, target: string) =>
  event(1, pubkey, [["e", target, "", "root"]], "返信");

describe("notificationRows", () => {
  it("まとめないときは、1 件ずつの行にする", () => {
    const events = [reaction("1", noteA), reaction("2", noteA)];
    expect(notificationRows(events, false).map((row) => row.type)).toEqual([
      "event",
      "event",
    ]);
  });

  it("隣り合う同じノートへのリアクションを 1 行にまとめる", () => {
    const events = [
      reaction("1", noteA),
      reaction("2", noteA, "🥰"),
      reaction("3", noteA),
    ];
    const rows = notificationRows(events, true);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.type === "group" && row.events).toEqual(events);
    expect(row?.type === "group" && row.action).toBe("reaction");
  });

  it("間に別の通知が挟まったら、そこで切る", () => {
    const events = [
      reaction("1", noteA),
      reply("9", noteA),
      reaction("2", noteA),
      reaction("3", noteA),
    ];
    expect(notificationRows(events, true).map((row) => row.type)).toEqual([
      "event",
      "event",
      "group",
    ]);
  });

  it("リアクションとリポストは別々にまとめる", () => {
    const events = [
      reaction("1", noteA),
      reaction("2", noteA),
      repost("3", noteA),
      repost("4", noteA),
    ];
    const rows = notificationRows(events, true);
    expect(rows.map((row) => row.type === "group" && row.action)).toEqual([
      "reaction",
      "repost",
    ]);
  });

  it("対象のノートが違えば、まとめない", () => {
    const events = [reaction("1", noteA), reaction("2", noteB)];
    expect(notificationRows(events, true).map((row) => row.type)).toEqual([
      "event",
      "event",
    ]);
  });

  it("まとまりの鍵は、新しい通知が上に足されても変わらない", () => {
    const older = [reaction("2", noteA), reaction("3", noteA)];
    const before = notificationRows(older, true)[0]?.key;
    const after = notificationRows([reaction("1", noteA), ...older], true)[0]
      ?.key;
    expect(after).toBe(before);
  });

  it("対象が読めないリアクションは、まとめずにそのまま出す", () => {
    const broken = event(7, "1", [], "+");
    const events = [broken, reaction("2", noteA)];
    expect(notificationRows(events, true).map((row) => row.type)).toEqual([
      "event",
      "event",
    ]);
  });
});

describe("actionTarget", () => {
  const hint = "wss://relay.example/";

  it("リアクションの対象を、e タグのリレーヒントと作者を持ったまま返す", () => {
    // NIP-25: "The `e` and `a` tags SHOULD include relay and pubkey hints"
    // 捕まえる変異: 対象を id だけに落とす —— ヒントのリレーにしか無い対象が「読み込めませんでした」になる
    const liked = event(7, "1", [
      ["e", noteA, hint, hex("f")],
      ["p", hex("f"), hint],
    ]);
    expect(actionTarget(liked)).toEqual({
      action: "reaction",
      target: { form: "id", id: noteA, relay: hint, pubkey: hex("f") },
    });
  });

  it("リポストの対象を、e タグのリレーヒントを持ったまま返す", () => {
    // NIP-18: "The repost event MUST include an `e` tag with the `id` of the note that is being reposted. That tag MUST include a relay URL as its third entry"
    // 捕まえる変異: 対象を id だけに落とす
    const reposted = event(6, "1", [
      ["e", noteA, hint],
      ["p", hex("f")],
    ]);
    expect(actionTarget(reposted)).toEqual({
      action: "repost",
      target: { form: "id", id: noteA, relay: hint, pubkey: hex("f") },
    });
  });
});

describe("actionRowsByTarget", () => {
  it("隣り合っていなくても、同じノートへの同じ操作を一番新しい位置に 1 行でまとめる", () => {
    const newest = reaction("1", noteA);
    const other = reaction("2", noteB);
    const older = reaction("3", noteA);
    const rows = actionRowsByTarget([newest, other, older], true);
    expect(rows.map((row) => row.key)).toEqual([`reaction:${noteA}`, other.id]);
    const [row] = rows;
    expect(row?.type === "group" && row.events).toEqual([newest, older]);
  });

  it("リアクションとリポストは混ぜない", () => {
    const rows = actionRowsByTarget(
      [
        reaction("1", noteA),
        repost("2", noteA),
        reaction("3", noteA),
        repost("4", noteA),
      ],
      true,
    );
    expect(rows.map((row) => row.key)).toEqual([
      `reaction:${noteA}`,
      `repost:${noteA}`,
    ]);
  });

  it("新しい反応が届いても、まとまりの鍵は変わらない", () => {
    const first = [reaction("1", noteA), reaction("2", noteA)];
    const later = [reaction("3", noteA), reaction("4", noteB), ...first];
    expect(actionRowsByTarget(first, true)[0]?.key).toBe(
      actionRowsByTarget(later, true)[0]?.key,
    );
  });

  it("まとめないときは、1 件ずつの行にする", () => {
    const events = [
      reaction("1", noteA),
      reaction("2", noteB),
      reaction("3", noteA),
    ];
    expect(actionRowsByTarget(events, false).map((row) => row.type)).toEqual([
      "event",
      "event",
      "event",
    ]);
  });
});

describe("groupActors", () => {
  it("同じ人は 1 人と数え、新しい順に並べる", () => {
    const events = [
      reaction("1", noteA, "🥰"),
      reaction("2", noteA),
      reaction("1", noteA),
    ];
    expect(groupActors(events)).toEqual([hex("1"), hex("2")]);
  });
});

describe("groupReactionContents", () => {
  it("同じ絵文字は 1 つにまとめ、新しい順に並べる", () => {
    const events = [
      reaction("1", noteA, "🥰"),
      reaction("2", noteA, "+"),
      reaction("3", noteA, "🥰"),
      reaction("4", noteA, ""),
    ];
    expect(groupReactionContents(events)).toEqual([
      { type: "text", content: "🥰" },
      { type: "like" },
    ]);
  });

  it("カスタム絵文字は、ショートコードと URL の組が違えば別に並べる", () => {
    // 捕まえる変異: ショートコードか URL の片方だけで突き合わせる（別の絵や別の名前が 1 つに潰れる）。
    const custom = (pubkey: string, name: string, url: string) =>
      event(
        7,
        pubkey,
        [
          ["e", noteA],
          ["emoji", name, url],
        ],
        `:${name}:`,
      );
    const events = [
      custom("1", "smile", "https://a.example/s.png"),
      custom("2", "smile", "https://b.example/s.png"),
      custom("3", "grin", "https://a.example/s.png"),
      custom("4", "smile", "https://a.example/s.png"),
    ];
    expect(groupReactionContents(events)).toEqual([
      { type: "emoji", name: "smile", url: "https://a.example/s.png" },
      { type: "emoji", name: "smile", url: "https://b.example/s.png" },
      { type: "emoji", name: "grin", url: "https://a.example/s.png" },
    ]);
  });
});

describe("rowAuthor", () => {
  it("まとまりは、いちばん新しい操作をした人", () => {
    const rows = notificationRows(
      [reaction("2", noteA), reaction("1", noteA)],
      true,
    );
    expect(rows.map(rowAuthor)).toEqual([hex("2")]);
  });

  // 送った人の読み取りは zapSender のテストで確かめる。ここでは、読めないときに
  // レシートの作者（ウォレットのサーバー）へ落ちないことを見る。
  it("Zap は、レシートを出したサーバーを人として出さない", () => {
    const receipt = event(9735, "9", [
      ["p", hex("f")],
      ["description", "{}"],
    ]);
    expect(
      rowAuthor({ type: "event", key: receipt.id, event: receipt }),
    ).toBeUndefined();
  });
});
