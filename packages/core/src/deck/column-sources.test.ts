import { describe, expect, it } from "vite-plus/test";
import { FALLBACK_RELAYS } from "../read/default-relays";
import {
  activitySource,
  allChannelsSource,
  articleCommentsSource,
  articleSource,
  bookmarksSource,
  channelMessagesSource,
  channelSource,
  channelsSource,
  chatModerationSource,
  followeesActivitySource,
  followeesSource,
  followersSource,
  followListSource,
  followSetPostsSource,
  followSetsIncludingSource,
  literalSource,
  notificationsSource,
  recentChannelMessagesSource,
  searchSource,
  userMediaSource,
  userPostsSource,
  userReactionsSource,
} from "./column-sources";

const VIEWER = "f".repeat(64);

describe("literalSource", () => {
  it("filters をそのまま渡す", () => {
    expect(
      literalSource({
        kind: "literal",
        filters: [{ kinds: [1], authors: ["abc"] }],
      }),
    ).toEqual({ type: "nostr", filters: [{ kinds: [1], authors: ["abc"] }] });
  });

  it("relays は指定があるときだけ載る", () => {
    // 捕まえる変異: relays を無条件に展開する (`relays: undefined` という
    // キーが生え、`NostrSource.relays !== undefined` を見ている
    // subscription-manager の明示リレー判定が、Outbox に任せたいカラムを
    // 「リレー 0 本の明示指定」として扱ってしまう)
    expect(
      literalSource({ kind: "literal", filters: [{ kinds: [1] }] }),
    ).not.toHaveProperty("relays");

    expect(
      literalSource({
        kind: "literal",
        filters: [{ kinds: [1] }],
        relays: ["wss://a/"],
      }),
    ).toEqual({
      type: "nostr",
      filters: [{ kinds: [1] }],
      relays: ["wss://a/"],
    });
  });
});

describe("followeesSource", () => {
  it("フォローリストを展開する", () => {
    // 捕まえる変異: authors を空にする (ホーム列が永久に空になる)
    expect(followeesSource([1], ["a", "b"], VIEWER)).toEqual({
      type: "nostr",
      filters: [{ kinds: [1, 1111], authors: ["a", "b", VIEWER] }],
    });
  });

  it("until を渡したときだけ、その時点より前に絞る", () => {
    // 捕まえる変異: `until: undefined` のキーを生やす / until を落とす
    expect(
      Object.keys(followeesSource([1], ["a"], VIEWER).filters[0]),
    ).not.toContain("until");
    expect(
      followeesSource([1], ["a"], VIEWER, { until: 1_700_000_000 }).filters[0]
        .until,
    ).toBe(1_700_000_000);
  });

  it("自分をフォローしていなくても自分を含め、重ねない", () => {
    // 捕まえる変異: フォロー一覧だけを authors にする (自分の投稿がホームに
    // 出ない) / 自己フォローのとき自分を 2 回入れる
    expect(
      followeesSource([1], ["a", VIEWER], VIEWER).filters[0].authors,
    ).toEqual(["a", VIEWER]);
  });

  it("フォロー 0 人でも authors を落とさない", () => {
    // 捕まえる変異: 空のときは authors を付けない
    // (`{ kinds: [1] }` は「誰の投稿でもよい」= firehose。フォロー 0 人の
    // 新規ユーザーのホーム列が、本物のリレーへの無制限購読になる)
    expect(followeesSource([1], [], VIEWER)).toEqual({
      type: "nostr",
      filters: [{ kinds: [1, 1111], authors: [VIEWER] }],
    });
  });

  it("チャンネルでの発言は、入れているときだけ取る", () => {
    // 捕まえる変異: 切っていても kind:42 を取る（使わない発言を流し続ける）/
    // 既に入っている kind を重ねる
    expect(followeesSource([1, 6], ["a"], VIEWER).filters[0].kinds).toEqual([
      1, 6, 1111, 16,
    ]);
    expect(
      followeesSource([1, 6], ["a"], VIEWER, { chats: true }).filters[0].kinds,
    ).toEqual([1, 6, 1111, 16, 42]);
    expect(
      followeesSource([1, 42], ["a"], VIEWER, { chats: true }).filters[0].kinds,
    ).toEqual([1, 42, 1111]);
  });

  it("投票と画像・動画の投稿は、入れているときだけ取る", () => {
    // 捕まえる変異: 切っていても取る（描かないイベントでページが埋まる）/
    // 入れても取らない（タイムラインに出ない）
    expect(
      followeesSource([1, 6], ["a"], VIEWER, { polls: true }).filters[0].kinds,
    ).toEqual([1, 6, 1111, 16, 1068]);
    expect(
      followeesSource([1, 6], ["a"], VIEWER, { media: true }).filters[0].kinds,
    ).toEqual([1, 6, 1111, 16, 20, 21, 22]);
    expect(
      followeesSource([1, 6], ["a"], VIEWER, {
        chats: false,
        polls: false,
        media: false,
      }).filters[0].kinds,
    ).toEqual([1, 6, 1111, 16]);
  });

  it("投稿を取るならコメントも取り、投稿を取らないなら取らない", () => {
    // 捕まえる変異: コメントを足さない（Amethyst などの返信がホームから抜ける）/
    // 投稿を取らないカラムにまで足す
    expect(followeesSource([1], ["a"], VIEWER).filters[0].kinds).toEqual([
      1, 1111,
    ]);
    expect(followeesSource([6], ["a"], VIEWER).filters[0].kinds).toEqual([
      6, 16,
    ]);
  });

  it("リポストを取るなら汎用リポストも取り、リポストを取らないなら取らない", () => {
    // 捕まえる変異: kind:16 を足さない（記事や動画のリポストがホームから抜ける）/
    // リポストを切ったカラムにまで足す
    expect(followeesSource([6], ["a"], VIEWER).filters[0].kinds).toContain(16);
    expect(followeesSource([1], ["a"], VIEWER).filters[0].kinds).not.toContain(
      16,
    );
  });

  it("渡したフォローリストを共有しない", () => {
    // 捕まえる変異: 配列を参照のまま渡す (呼び出し側が後で配列を破壊的に
    // 変更すると、既に作った NostrSource の中身が黙って変わる)
    const followees = ["a"];
    const resolved = followeesSource([1], followees, VIEWER);
    followees.push("b");
    expect(resolved.filters[0].authors).toEqual(["a", VIEWER]);
  });
});

describe("followeesActivitySource", () => {
  it("フォロー中の人のリアクションとリポストを取り、自分は入れない", () => {
    expect(followeesActivitySource(["a", VIEWER, "a"], VIEWER)).toEqual({
      type: "nostr",
      filters: [{ kinds: [7, 6, 16], authors: ["a"] }],
    });
  });

  it("フォローが 0 人なら authors を落とさず空にする", () => {
    expect(followeesActivitySource([], VIEWER).filters[0].authors).toEqual([]);
  });
});

describe("人と投稿", () => {
  it("ユーザーの投稿は投稿とリポストを対象ユーザーから集める", () => {
    // 捕まえる変異: kind:6・kind:16 または対象 pubkey を落とし、表示範囲を狭める。
    expect(userPostsSource("a".repeat(64))).toEqual({
      type: "nostr",
      filters: [{ kinds: [1, 6, 1111, 16], authors: ["a".repeat(64)] }],
    });
  });

  it("ユーザーのチャンネルでの発言・投票・画像と動画の投稿は、入れているときだけ取る", () => {
    // 捕まえる変異: 切っていても取る / 入れても取らない
    expect(
      userPostsSource("a".repeat(64), { chats: true }).filters[0].kinds,
    ).toEqual([1, 6, 1111, 16, 42]);
    expect(
      userPostsSource("a".repeat(64), { polls: true, media: true }).filters[0]
        .kinds,
    ).toEqual([1, 6, 1111, 16, 1068, 20, 21, 22]);
  });

  it("ユーザーのメディアは、リポストを除いた投稿と画像・動画の投稿を取る", () => {
    // 捕まえる変異: kind:20/21/22 を取らない（画像を見せる専用の投稿が出ない）/
    // リポストを取る（他人の添付が並ぶ）
    expect(userMediaSource("a".repeat(64))).toEqual({
      type: "nostr",
      filters: [{ kinds: [1, 20, 21, 22], authors: ["a".repeat(64)] }],
    });
    expect(
      userMediaSource("a".repeat(64), { chats: true }).filters[0].kinds,
    ).toEqual([1, 20, 21, 22, 42]);
  });

  it("ユーザーのリアクションは対象ユーザーの kind:7 を集める", () => {
    expect(userReactionsSource("a".repeat(64))).toEqual({
      type: "nostr",
      filters: [{ kinds: [7], authors: ["a".repeat(64)] }],
    });
  });

  it("フォロー中一覧は対象ユーザーの最新版 kind:3 を集める", () => {
    // 捕まえる変異: limit を落として旧版まで集める。
    expect(followListSource("a".repeat(64))).toEqual({
      type: "nostr",
      filters: [{ kinds: [3], authors: ["a".repeat(64)], limit: 1 }],
    });
  });

  it("フォロワー一覧は対象ユーザーを指す kind:3 を逆引きする", () => {
    // 捕まえる変異: authors フィルタにして対象本人の kind:3 だけを読む。
    expect(followersSource("a".repeat(64))).toEqual({
      type: "nostr",
      filters: [{ kinds: [3], "#p": ["a".repeat(64)] }],
    });
  });

  it("activity は e と q の両方で対象イベントを逆引きする", () => {
    const target = "b".repeat(64);
    expect(activitySource(target)).toEqual({
      type: "nostr",
      filters: [
        { kinds: [6, 7, 16], "#e": [target] },
        { kinds: [1], "#q": [target] },
      ],
    });
  });

  it("記事を受け取ったリレーは、書いた人のリレーに足す", () => {
    const source = articleSource("a".repeat(64), "post", [
      "wss://search.example/",
    ]);
    // 捕まえる変異: `relays` で書いた人のリレーを置き換える（書き直した版を逃す）
    expect(source.relays).toBeUndefined();
    expect(source.extraRelays).toEqual(["wss://search.example/"]);
  });
});

describe("notificationsSource", () => {
  it("自分宛を read リレーで待つ", () => {
    // 捕まえる変異: `#p` に viewer ではなく空配列を入れる (誰にもマッチ
    // しないカラムになる) / kinds を [1] だけにする (リアクションと
    // リポストの通知が丸ごと消える)
    expect(
      notificationsSource(VIEWER, {
        phase: "ready",
        entries: [{ url: "wss://inbox/", read: true, write: false }],
      }),
    ).toEqual({
      type: "nostr",
      filters: [{ kinds: [1, 6, 16, 7, 9735, 42, 1111], "#p": [VIEWER] }],
      relays: ["wss://inbox/"],
    });
  });

  it("read リレーが 0 本なら fallback へ落とす", () => {
    // 捕まえる変異: `relays: []` をそのまま載せる。空配列は
    // 「リレー 0 本の明示指定」として扱われるので、通知が永久に来ない
    // カラムが黙って出来上がる (`authors: []` と同じ罠)。
    expect(notificationsSource(VIEWER, { phase: "missing" })).toEqual({
      type: "nostr",
      filters: [{ kinds: [1, 6, 16, 7, 9735, 42, 1111], "#p": [VIEWER] }],
      relays: [...FALLBACK_RELAYS],
    });
  });

  it("リレーリストの取得中は、まだ購読しない", () => {
    // 捕まえる変異: loading と missing をどちらも read リレー 0 本として
    // fallback へ落とす。起動のたびに外部 3 本へ一瞬購読してから本来の
    // inbox へ張り直す挙動が戻る。
    expect(notificationsSource(VIEWER, { phase: "loading" })).toBeUndefined();
    expect(
      notificationsSource(VIEWER, { phase: "signed-out" }),
    ).toBeUndefined();
  });

  it("取得済みでも read リレーが無ければ fallback へ落とす", () => {
    // 捕まえる変異: kind:10002 が存在することだけを見て空配列を素通しする。
    expect(
      notificationsSource(VIEWER, {
        phase: "ready",
        entries: [{ url: "wss://outbox/", read: false, write: true }],
      }),
    ).toMatchObject({ relays: [...FALLBACK_RELAYS] });
  });
});

describe("bookmarksSource", () => {
  const A = "a".repeat(64);
  const B = "b".repeat(64);

  it("今のブックマークを ids にする", () => {
    expect(bookmarksSource({ ids: ["a", "b"], addresses: [] })).toEqual({
      type: "nostr",
      filters: [{ ids: ["a", "b"] }],
    });
  });

  it("ブックマークが 0 件でも ids を落とさない", () => {
    // 捕まえる変異: 空なら ids を省く（NIP-01 では「誰の何でもよい」になる）
    expect(bookmarksSource({ ids: [], addresses: [] })).toEqual({
      type: "nostr",
      filters: [{ ids: [] }],
    });
  });

  it("住所で指したものは、kind と書いた人ごとに d で引く", () => {
    // 捕まえる変異: 住所を引かない / kind だけでまとめて別の人の同じ d まで引く
    expect(
      bookmarksSource({
        ids: ["x"],
        addresses: [
          { kind: 30023, pubkey: A, identifier: "one" },
          { kind: 30023, pubkey: A, identifier: "two" },
          { kind: 30023, pubkey: B, identifier: "one" },
          { kind: 30000, pubkey: A, identifier: "list" },
        ],
      }).filters,
    ).toEqual([
      { ids: ["x"] },
      { kinds: [30023], authors: [A], "#d": ["one", "two"] },
      { kinds: [30023], authors: [B], "#d": ["one"] },
      { kinds: [30000], authors: [A], "#d": ["list"] },
    ]);
  });

  it("住所だけのときは、空の ids を足さない", () => {
    expect(
      bookmarksSource({
        ids: [],
        addresses: [{ kind: 30023, pubkey: A, identifier: "one" }],
      }).filters,
    ).toEqual([{ kinds: [30023], authors: [A], "#d": ["one"] }]);
  });
});

describe("searchSource", () => {
  it("書いた条件を NIP-50 の問い合わせに直し、検索リレーへ送る", () => {
    // 捕まえる変異: 検索リレーを無視して Outbox に任せる（著者が無いので
    // どこへも届かない）／条件を素通しする
    expect(
      searchSource("ねこ #nostr kind:1", ["wss://search.example/"]),
    ).toEqual({
      type: "nostr",
      filters: [{ kinds: [1], search: "ねこ", "#t": ["nostr"] }],
      relays: ["wss://search.example/"],
    });
  });

  it("from:follows は指定したフォロー中の著者で絞る", () => {
    expect(
      searchSource(
        "ねこ from:follows",
        ["wss://search.example/"],
        ["a".repeat(64)],
      ),
    ).toEqual({
      type: "nostr",
      filters: [{ kinds: [1], search: "ねこ", authors: ["a".repeat(64)] }],
      relays: ["wss://search.example/"],
    });
  });

  it("言葉が無い条件は検索リレーへ送らず、ふつうの行き先で読む", () => {
    // 捕まえる変異: search の無い REQ を検索リレーへ送る（search filter is required で断られる）
    expect(
      searchSource("from:follows", ["wss://search.example/"], ["a".repeat(64)]),
    ).toEqual({
      type: "nostr",
      filters: [{ kinds: [1], authors: ["a".repeat(64)] }],
    });
    expect(searchSource("#nostr", ["wss://search.example/"])).toEqual({
      type: "nostr",
      filters: [{ kinds: [1], "#t": ["nostr"] }],
    });
  });
});

describe("チャンネル", () => {
  const CHANNEL = "1".repeat(64);
  const RELAYS = ["wss://yabu.me/" as const];

  it("リレーが 1 本も分からないうちは購読しない", () => {
    // 捕まえる変異: relays: [] を載せる（0 本の明示指定になり、何も届かないまま終わる）
    expect(channelMessagesSource(CHANNEL, [])).toBeUndefined();
    expect(channelSource(CHANNEL, [])).toBeUndefined();
  });

  it("発言はチャンネルを #e で指すものを、チャンネルのリレーから取る", () => {
    expect(channelMessagesSource(CHANNEL, RELAYS)).toEqual({
      type: "nostr",
      filters: [{ kinds: [42], "#e": [CHANNEL] }],
      relays: ["wss://yabu.me/"],
    });
  });

  it("ミュートは、並んでいる発言によらない条件で取る", () => {
    // 捕まえる変異: 発言の id を条件に入れる（発言が届くたびに購読を張り直す）
    expect(chatModerationSource(RELAYS)?.filters).toEqual([
      { kinds: [43, 44], limit: 500 },
    ]);
  });

  it("チャンネルの id が無ければ情報を取りにいかない", () => {
    // 捕まえる変異: ids: [] で購読する（該当なしの購読が張られる）
    expect(channelsSource([], RELAYS)).toBeUndefined();
  });
});

describe("チャンネルの一覧", () => {
  const RELAYS = ["wss://yabu.me/" as const];

  it("すべてのチャンネルは件数に上限を切って取る", () => {
    // 捕まえる変異: limit を外す（リレーにあるチャンネルを全部返させる）
    expect(allChannelsSource(RELAYS)?.filters).toEqual([
      { kinds: [40], limit: 1000 },
      { kinds: [41], limit: 1000 },
    ]);
  });

  it("最近の発言は期間と件数を切って取る", () => {
    expect(recentChannelMessagesSource(RELAYS, 100)?.filters).toEqual([
      { kinds: [42], since: 100, limit: 500 },
    ]);
  });
});

describe("followSetPostsSource", () => {
  it("リストが届くまでは張らず、0 人なら該当者なしのまま渡す", () => {
    // 捕まえる変異: 0 人で authors を落とす（誰の投稿でもよい購読になる）
    expect(followSetPostsSource(undefined)).toBeUndefined();
    expect(followSetPostsSource([])).toEqual({
      type: "nostr",
      filters: [{ kinds: [1, 6, 1111, 16], authors: [] }],
    });
  });

  it("チャンネルでの発言は、入れているときだけ取る", () => {
    // 捕まえる変異: 切っていても kind:42 を取る / 入れても取らない
    expect(followSetPostsSource(["a"])?.filters[0].kinds).toEqual([
      1, 6, 1111, 16,
    ]);
    expect(
      followSetPostsSource(["a"], { chats: true })?.filters[0].kinds,
    ).toEqual([1, 6, 1111, 16, 42]);
  });

  it("リストの投票と画像・動画の投稿は、入れているときだけ取る", () => {
    // 捕まえる変異: リストのカラムでだけ切り替えが効かない
    expect(
      followSetPostsSource(["a"], { polls: true, media: true })?.filters[0]
        .kinds,
    ).toEqual([1, 6, 1111, 16, 1068, 20, 21, 22]);
  });
});

describe("followSetsIncludingSource", () => {
  it("リレーが分かるまでは張らない", () => {
    // 捕まえる変異: 0 本の明示指定で張る（何も届かないまま終わる）
    expect(followSetsIncludingSource(VIEWER, [])).toBeUndefined();
    expect(followSetsIncludingSource(VIEWER, ["wss://relay.example/"])).toEqual(
      {
        type: "nostr",
        filters: [{ kinds: [30000], "#p": [VIEWER], limit: 200 }],
        relays: ["wss://relay.example/"],
      },
    );
  });
});

describe("articleCommentsSource", () => {
  const PK = "a".repeat(64);

  it("記事の住所を大文字の A で指すコメントを取る", () => {
    // 捕まえる変異: 小文字の a で引く（記事への直接のコメントしか取れず、返信が抜ける）
    expect(articleCommentsSource(PK, "post")).toEqual({
      type: "nostr",
      filters: [{ kinds: [1111], "#A": [`30023:${PK}:post`] }],
    });
  });

  it("記事のリレーは既定のリレーに足し、それだけに絞らない", () => {
    // 捕まえる変異: 記事のリレーだけを明示する（ほかのリレーに書かれたコメントが見えない）
    const source = articleCommentsSource(PK, "post", ["wss://article/"]);
    expect(source.relays).toBeUndefined();
    expect(source.extraRelays).toEqual(["wss://article/"]);
  });
});
