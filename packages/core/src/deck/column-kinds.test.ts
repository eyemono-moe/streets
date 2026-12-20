import { describe, expect, it } from "vite-plus/test";
import type { SectionStatus } from "../read/source";
import type { RelayUrl } from "../relay/relay-connection";
import {
  type ColumnSource,
  columnAlerts,
  columnFacets,
  columnMutedDisplay,
  columnStatus,
  columnTitle,
} from "./column-kinds";
import {
  buildChannelColumn,
  buildColumn,
  buildFolloweesColumn,
  buildRelayColumn,
  buildThreadColumn,
  buildUserColumn,
} from "./column-presets";
import { type ColumnDef, defaultColumns } from "./deck";

const PUBKEY = "a".repeat(64);

const must = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error("想定したカラムが作れなかった");
  return value;
};

describe("columnTitle", () => {
  it("人に紐づくカラムは、保存した npub ではなく人として返す", () => {
    const column = buildUserColumn(PUBKEY);
    expect(column.title).toMatch(/^@npub/);
    expect(columnTitle(column)).toEqual({ person: PUBKEY });
    expect(columnTitle(buildFolloweesColumn(PUBKEY))).toEqual({
      person: PUBKEY,
      message: { key: "column.title.followees" },
    });
  });

  it("種類で決まるカラムは、保存した題名を使わない", () => {
    const home: ColumnDef = {
      ...must(defaultColumns([])[0]),
      title: "変えた名前",
    };
    expect(columnTitle(home)).toEqual({
      message: { key: "column.title.home" },
    });
  });

  it("検索・リレー全体は、条件から決める", () => {
    expect(columnTitle(must(buildColumn("search", "ねこ")))).toEqual({
      text: "ねこ",
    });
    expect(
      columnTitle(must(buildRelayColumn(["wss://relay.example/"]))),
    ).toEqual({
      text: "wss://relay.example",
    });
  });

  it("条件を直に書いたカラムは、足したときの題名を使う", () => {
    const custom: ColumnDef = {
      id: "x",
      title: "リレーの kind:7",
      source: {
        kind: "literal",
        filters: [{ kinds: [7], authors: [PUBKEY] }],
        relays: ["wss://a.example/" as RelayUrl],
      },
    };
    expect(columnTitle(custom)).toEqual({ text: "リレーの kind:7" });
  });
});

const column = (source: ColumnSource): ColumnDef => ({
  id: "x",
  title: "x",
  source,
});

describe("columnFacets", () => {
  it("ホームはリプライ・引用・リポスト・チャンネルでの発言・投票・画像と動画を出し、リアクションとメンションは出さない", () => {
    // 捕まえる変異: 種類に関わらず全項目を出す
    expect(columnFacets(column({ kind: "followees", kinds: [1, 6] }))).toEqual([
      "replies",
      "quotes",
      "reposts",
      "chats",
      "polls",
      "media",
    ]);
  });

  it("投票と画像・動画は、人の投稿を並べるカラムにだけ出し、通知には出さない", () => {
    // 捕まえる変異: 通知にも出す（通知には流れないので、切っても何も起きない）/
    // ユーザー・リストのカラムで切れない
    expect(columnFacets(column({ kind: "notifications" }))).not.toContain(
      "polls",
    );
    expect(columnFacets(column({ kind: "notifications" }))).not.toContain(
      "media",
    );
    const sources: ColumnSource[] = [
      { kind: "user", pubkey: "a" },
      { kind: "follow-set", pubkey: "a", identifier: "x" },
      { kind: "timeslip", kinds: [1, 6], until: 0 },
    ];
    for (const source of sources) {
      expect(columnFacets(column(source))).toEqual(
        expect.arrayContaining(["polls", "media"]),
      );
    }
  });

  it("チャンネルでの発言の切り替えは通知とホームに出し、チャンネルのカラムには出さない", () => {
    // 捕まえる変異: チャンネルのカラムにも出す（切ると発言が全部消える）
    expect(columnFacets(column({ kind: "notifications" }))).toContain("chats");
    expect(
      columnFacets(column({ kind: "channel", id: "a".repeat(64) })),
    ).not.toContain("chats");
  });

  it("ユーザーのカラムも、チャンネルでの発言を切り替えられる", () => {
    // 捕まえる変異: ホームと通知にだけ出す（ユーザーのカラムで切れない）
    expect(columnFacets(column({ kind: "user", pubkey: "a" }))).toContain(
      "chats",
    );
  });

  it("リストのカラムも、チャンネルでの発言を切り替えられる", () => {
    // 捕まえる変異: リストのカラムで切れない（発言が流れないか、切れない）
    expect(
      columnFacets(
        column({ kind: "follow-set", pubkey: "a", identifier: "x" }),
      ),
    ).toContain("chats");
  });

  it("通知だけがメンションを出す", () => {
    // 捕まえる変異: メンションをどのカラムにも出す（ホームで切ると普通の投稿が消える）
    expect(columnFacets(column({ kind: "notifications" }))).toContain(
      "mentions",
    );
    expect(columnFacets(column({ kind: "user", pubkey: "a" }))).not.toContain(
      "mentions",
    );
  });

  it("ハッシュタグ（literal）はフィルタの kinds で決まる", () => {
    // 捕まえる変異: literal をまとめて「決められない」にする（無意味な項目が出る）
    expect(
      columnFacets(
        column({ kind: "literal", filters: [{ kinds: [1], "#t": ["nostr"] }] }),
      ),
    ).toEqual(["replies", "quotes"]);
  });

  it("kinds を持たないフィルタは決められないので全項目を出す", () => {
    expect(
      columnFacets(column({ kind: "literal", filters: [{ ids: ["a"] }] })),
    ).toEqual(["replies", "quotes", "reposts", "reactions"]);
  });

  it("フォロー一覧（kind:3）には項目が無い", () => {
    expect(
      columnFacets(column({ kind: "followees-list", pubkey: "a" })),
    ).toEqual([]);
  });
});

const status = (incomplete?: SectionStatus["incomplete"]): SectionStatus => ({
  phase: "settled",
  ...(incomplete ? { incomplete } : {}),
});

const explicit: ColumnDef = {
  id: "a",
  title: "a",
  source: { kind: "literal", filters: [{ kinds: [1] }], relays: ["wss://a/"] },
};

const routed: ColumnDef = {
  id: "b",
  title: "b",
  source: { kind: "followees", kinds: [1] },
};

const notifications: ColumnDef = {
  id: "c",
  title: "通知",
  source: { kind: "notifications" },
};

const missing = { phase: "missing" } as const;
const hasRelays = {
  phase: "ready",
  entries: [
    { url: "wss://one/" as const, read: true, write: true },
    { url: "wss://two/" as const, read: true, write: false },
  ],
} as const;
const loading = { phase: "loading" } as const;

describe("columnAlerts", () => {
  it("明示リレーが到達不能なら 1 件返す", () => {
    // 捕まえる変異: unreachableRelays 以外のフィールド (unroutableAuthors など) を見る。
    expect(
      columnAlerts(
        explicit,
        status({
          unreachableRelays: 1,
          unroutableAuthors: 0,
          uncoveredAuthors: 0,
        }),
        hasRelays,
      ),
    ).toHaveLength(1);
  });

  it("Outbox が選んだリレーが到達不能でも 0 件", () => {
    // 捕まえる変異: source の種類を見ず判定する —— ユーザーが変えられないリレーは診断値扱い。
    expect(
      columnAlerts(
        routed,
        status({
          unreachableRelays: 3,
          unroutableAuthors: 0,
          uncoveredAuthors: 0,
        }),
        hasRelays,
      ),
    ).toEqual([]);
  });

  it("uncoveredAuthors だけでは 0 件", () => {
    // 捕まえる変異: incomplete が立っていれば何でも alert にする (接続予算超過は行動できない)。
    expect(
      columnAlerts(
        explicit,
        status({
          unreachableRelays: 0,
          unroutableAuthors: 0,
          uncoveredAuthors: 12,
        }),
        hasRelays,
      ),
    ).toEqual([]);
  });

  it("指定したリレーが繋がないリレーなら、その本数を知らせる", () => {
    const alerts = columnAlerts(explicit, status(), hasRelays, "outbox", [
      "wss://a/",
      "wss://other/",
    ]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.message).toEqual({
      key: "column.alert.relaysBlocked",
      count: 1,
    });
  });

  it("Outbox が選ぶカラムでは、繋がないリレーを知らせない", () => {
    expect(
      columnAlerts(routed, status(), hasRelays, "outbox", ["wss://a/"]),
    ).toEqual([]);
  });

  it("incomplete が無ければ 0 件", () => {
    // 捕まえる変異: incomplete を undefined のまま数値として読む
    expect(columnAlerts(explicit, status(), hasRelays)).toEqual([]);
  });

  it("literal でも relays を指定していなければ 0 件", () => {
    // 捕まえる変異: literal かどうかだけを見て relays の有無を見ない (relays 無しは Outbox 任せ)。
    const routedLiteral: ColumnDef = {
      id: "d",
      title: "d",
      source: { kind: "literal", filters: [{ kinds: [1], authors: ["abc"] }] },
    };
    expect(
      columnAlerts(
        routedLiteral,
        status({
          unreachableRelays: 2,
          unroutableAuthors: 0,
          uncoveredAuthors: 0,
        }),
        hasRelays,
      ),
    ).toEqual([]);
  });

  it("通知列で自分のリレー設定が無ければ知らせる", () => {
    // 捕まえる変異: この警告を出さない (無反応か kind:10002 欠如か、画面からは区別できない)。
    const alerts = columnAlerts(notifications, status(), missing);
    expect(alerts).toHaveLength(1);
    // 捕まえる変異: 警告の種類が差し替わる。
    expect(alerts[0]?.message.key).toBe("column.alert.relayListMissing");
  });

  it("リレー設定が引けていれば知らせない", () => {
    // 捕まえる変異: context を見ずに常に出す。
    expect(columnAlerts(notifications, status(), hasRelays)).toEqual([]);
  });

  it("通知以外の列では出さない", () => {
    // 捕まえる変異: source.kind を見ない (ホーム/明示リレー列は kind:10002 を必要としない)。
    expect(columnAlerts(routed, status(), missing)).toEqual([]);
    expect(columnAlerts(explicit, status(), missing)).toEqual([]);
  });

  it("settle 前は readRelayCount が 0 でも出さない", () => {
    // 捕まえる変異: ゲートを外す (起動直後の未着信を「設定無し」と確定させてしまう)。
    expect(columnAlerts(notifications, status(), loading)).toEqual([]);
  });

  it("通知列は read リレーが到達不能なら知らせる", () => {
    // 捕まえる変異: この警告を出さない (`literal` 用の分岐には引っかからず黙ってしまう)。
    const alerts = columnAlerts(
      notifications,
      status({
        unreachableRelays: 2,
        unroutableAuthors: 0,
        uncoveredAuthors: 0,
      }),
      hasRelays,
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.action.key).toBe(
      "column.alert.readRelaysUnreachableAction",
    );
  });

  it("通知列以外では read リレーの到達不能を出さない", () => {
    // 捕まえる変異: source.kind を見ない (通知向け分岐が routed へ漏れていないか確認)。
    expect(
      columnAlerts(
        routed,
        status({
          unreachableRelays: 2,
          unroutableAuthors: 0,
          uncoveredAuthors: 0,
        }),
        hasRelays,
      ),
    ).toEqual([]);
  });

  it("fallback が不通でもユーザー設定の不通とは表示しない", () => {
    // 捕まえる変異: ゲートしない (fallback の不通とユーザー設定の不通を混同する)。
    const alerts = columnAlerts(
      notifications,
      status({
        unreachableRelays: 3,
        unroutableAuthors: 0,
        uncoveredAuthors: 0,
      }),
      missing,
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.message.key).not.toBe(
      "column.alert.readRelaysUnreachable",
    );
  });
});

describe("columnAlerts と読み方", () => {
  const user: ColumnDef = {
    id: "u",
    title: "u",
    source: { kind: "user", pubkey: "f".repeat(64) },
  };
  const incomplete = (
    patch: Partial<NonNullable<SectionStatus["incomplete"]>>,
  ) =>
    status({
      unreachableRelays: 0,
      unroutableAuthors: 0,
      uncoveredAuthors: 0,
      ...patch,
    });

  it("読み込みリレーだけを読んでいて届かないなら知らせる", () => {
    const alerts = columnAlerts(
      routed,
      incomplete({ unreachableRelays: 2 }),
      hasRelays,
      "direct",
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toEqual({
      key: "column.alert.directUnreachable",
      count: 2,
    });
  });

  it("Outbox で読んでいるときは、Outbox が選んだリレーの不達を知らせない", () => {
    expect(
      columnAlerts(routed, incomplete({ unreachableRelays: 2 }), hasRelays),
    ).toEqual([]);
  });

  it("1 人のカラムでその人のリレー設定が無ければ、切り替えられることを知らせる", () => {
    const alerts = columnAlerts(
      user,
      incomplete({ unroutableAuthors: 1 }),
      hasRelays,
      "outbox",
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].action.key).toBe("column.alert.unroutableAction");
  });

  it("取得中はリレー設定が無いと言わない", () => {
    expect(
      columnAlerts(
        user,
        {
          phase: "streaming",
          incomplete: {
            unreachableRelays: 0,
            unroutableAuthors: 1,
            uncoveredAuthors: 0,
          },
        },
        hasRelays,
      ),
    ).toEqual([]);
  });

  it("フォロー中の人のカラムでは、設定の無い人がいても知らせない", () => {
    expect(
      columnAlerts(routed, incomplete({ unroutableAuthors: 3 }), hasRelays),
    ).toEqual([]);
  });
});

describe("columnStatus", () => {
  it("セクションが無ければ取得前", () => {
    // 捕まえる変異: 空の every を真として「落ち着いた」にする（通知の警告が起動直後に出る）
    expect(columnStatus([])).toEqual({ phase: "initial" });
  });

  it("全部が落ち着くまでは落ち着いたとしない", () => {
    expect(
      columnStatus([{ phase: "settled" }, { phase: "initial" }]).phase,
    ).toBe("streaming");
    expect(
      columnStatus([{ phase: "settled" }, { phase: "settled" }]).phase,
    ).toBe("settled");
  });

  it("届かなかった数を足し合わせる", () => {
    const incomplete = {
      unreachableRelays: 1,
      unroutableAuthors: 2,
      uncoveredAuthors: 0,
    };
    expect(
      columnStatus([
        { phase: "settled", incomplete },
        { phase: "settled" },
        { phase: "settled", incomplete },
      ]),
    ).toEqual({
      phase: "settled",
      incomplete: {
        unreachableRelays: 2,
        unroutableAuthors: 4,
        uncoveredAuthors: 0,
      },
    });
  });
});

describe("columnTitle（チャンネル）", () => {
  it("チャンネルは情報が届いたら名前で呼べるよう、id と足したときの題名を返す", () => {
    // 捕まえる変異: 保存した題名だけを返す（URL から開くと仮の名前のままになる）
    expect(
      columnTitle({
        id: "x",
        title: "aaaaaaaa",
        source: { kind: "channel", id: "a".repeat(64) },
      }),
    ).toEqual({ channel: "a".repeat(64), fallback: "aaaaaaaa" });
  });

  it("チャンネルの情報は「〈名前〉の情報」と呼ぶ", () => {
    // 捕まえる変異: 名前だけを返す（チャンネルのカラムと情報のカラムが同じ題名になる）
    expect(
      columnTitle({
        id: "x",
        title: "aaaaaaaa",
        source: { kind: "channel-info", id: "a".repeat(64) },
      }),
    ).toEqual({
      channel: "a".repeat(64),
      message: { key: "column.title.info" },
      fallback: "aaaaaaaa",
    });
  });
});

describe("columnMutedDisplay", () => {
  it("既定はカラムの種類で決まり、カラムに保存した見せ方で変えられる", () => {
    const home = must(defaultColumns([])[0]);
    expect(columnMutedDisplay(home)).toBe("hide");
    expect(columnMutedDisplay({ ...home, muted: "fold" })).toBe("fold");
    expect(columnMutedDisplay(buildUserColumn(PUBKEY))).toBe("show");
    expect(columnMutedDisplay(buildThreadColumn("b".repeat(64)))).toBe("fold");
  });

  it("投稿が流れないカラムでは扱わない", () => {
    expect(columnMutedDisplay(buildFolloweesColumn(PUBKEY))).toBeUndefined();
  });

  it("畳めないカラムに「畳む」が保存されていたら隠す", () => {
    // 捕まえる変異: 畳めないブロックに「畳む」を渡し、ミュートした投稿がそのまま出る。
    const channel = buildChannelColumn("b".repeat(64), undefined);
    expect(columnMutedDisplay({ ...channel, muted: "fold" })).toBe("hide");
  });
});
