import { FOLLOW_SET_KIND } from "../lists/follow-set";
import type { BookmarkRefs } from "../nostr/bookmark";
import {
  CHANNEL_CREATE_KIND,
  CHANNEL_HIDE_MESSAGE_KIND,
  CHANNEL_MESSAGE_KIND,
  CHANNEL_METADATA_KIND,
  CHANNEL_MUTE_USER_KIND,
} from "../nostr/channel";
import { COMMENT_KIND } from "../nostr/comment";
import { LONG_FORM_KIND } from "../nostr/long-form";
import {
  PICTURE_KIND,
  SHORT_VIDEO_KIND,
  VIDEO_KIND,
} from "../nostr/media-post";
import { PINNED_NOTES_KIND } from "../nostr/pinned-notes";
import { GENERIC_REPOST_KIND } from "../nostr/repost";
import { FALLBACK_RELAYS } from "../read/default-relays";
import type { NostrSource } from "../read/source";
import type { RelayFilter, RelayUrl } from "../relay/relay-connection";
import { parseSearchQuery, searchFilter } from "../search/query";
import type { RelayListState } from "../settings/relay-list-state";
import {
  type ColumnSourceOf,
  FOLLOWEES_ACTIVITY_KINDS,
  type FetchedShow,
  fetchedKinds,
  NOTIFICATION_KINDS,
  TIMELINE_KINDS,
} from "./column-kinds";

/*
 * デッキが保存する「意図」から、読み取り層へ渡す「クエリ」を作る。フォローリストの
 * ような変わる値はデッキへ焼き込まず、ここへ読むたびに渡す。`undefined` は
 * 「まだ分からない」で、ブロックはその間は購読を張らない。
 */

export const literalSource = (
  source: ColumnSourceOf<"literal">,
): NostrSource =>
  // `relays` は指定があるときだけ載せる。`relays: undefined` というキーを
  // 生やすと、明示リレーかどうかを `!== undefined` で見ている側から
  // 「リレー 0 本の明示指定」に見える。
  source.relays
    ? { type: "nostr", filters: source.filters, relays: source.relays }
    : { type: "nostr", filters: source.filters };

/**
 * 保存したデッキの kinds には書き足さず、読むときに足す。
 *
 * - 投稿（kind:1）を取るなら、コメント（kind:1111）も取る。Amethyst などは kind:1 への
 *   返信をコメントで書くので、取らないとその人たちの返信だけが流れから抜ける
 * - リポスト（kind:6）を取るなら、汎用リポスト（kind:16）も取る。kind:6 は kind:1 にしか
 *   使えないので、記事や動画を流した人のリポストだけが抜ける
 */
const withReadKinds = (kinds: readonly number[]): number[] => [
  ...new Set([
    ...kinds,
    ...(kinds.includes(1) ? [COMMENT_KIND] : []),
    ...(kinds.includes(6) ? [GENERIC_REPOST_KIND] : []),
  ]),
];

// フォロー 0 人でも `authors` を落とさない —— `{ kinds: [1] }` は
// NIP-01 では「誰の投稿でもよい」であり、本物のリレーへの無制限購読に
// なる。空配列は「該当者なし」であって「無制限」ではない。
// 自分をフォローしていなくても自分の投稿はホームに出す。フォロー一覧
// （kind:3）には書き足さず、読むときだけ足す。
export const followeesSource = (
  kinds: readonly number[],
  followees: readonly string[],
  viewer: string,
  options: FetchedShow & { until?: number } = {},
): NostrSource => ({
  type: "nostr",
  filters: [
    {
      kinds: [...new Set([...withReadKinds(kinds), ...fetchedKinds(options)])],
      authors: [...new Set([...followees, viewer])],
      ...(options.until === undefined ? {} : { until: options.until }),
    },
  ],
});

/**
 * フォロー中の人のリアクション・リポスト。自分は入れない —— 自分が何に反応したかは
 * 流れに出しても意味が無い。0 人のときは `authors: []`（該当者なし）のまま。
 */
export const followeesActivitySource = (
  followees: readonly string[],
  viewer: string,
): NostrSource => ({
  type: "nostr",
  filters: [
    {
      kinds: [...FOLLOWEES_ACTIVITY_KINDS],
      authors: [...new Set(followees)].filter((pubkey) => pubkey !== viewer),
    },
  ],
});

/**
 * 言葉での検索は Outbox で行き先を決められないので、検索に答えるリレー（設定か
 * 既定）へ明示的に送る。言葉が無い条件（`#nostr` や `from:` だけ）は検索では
 * ないので送らない。検索リレーの多くは `search` の無い REQ を断る。そのときは
 * 行き先を決めず、著者がいればその人の書き込み先、いなければ既定のリレーから読む。
 */
export const searchSource = (
  query: string,
  relays: readonly RelayUrl[],
  followees: readonly string[] = [],
): NostrSource => {
  const filter = searchFilter(parseSearchQuery(query), followees);
  return filter.search === undefined
    ? { type: "nostr", filters: [filter] }
    : { type: "nostr", filters: [filter], relays: [...relays] };
};

/**
 * `#p` フィルタには `authors` が無いので Outbox でルーティングできない
 * (`query-plan.ts`: 著者を指定していないフィルタは fallback へ同報)。
 * NIP-65 は publish 側に「`#p` で指した相手の read リレーへも送る」を
 * SHOULD で求めているので、待ち受けるべきはそこ。
 */
export const notificationsSource = (
  viewer: string,
  relayList: RelayListState,
  fallback: readonly RelayUrl[] = FALLBACK_RELAYS,
): NostrSource | undefined => {
  // 取得中は待つ。fallback へ一瞬購読してから本来の read リレーへ張り直すことを防ぐ。
  if (relayList.phase === "signed-out" || relayList.phase === "loading") {
    return undefined;
  }
  const readRelays =
    relayList.phase === "ready"
      ? relayList.entries
          .filter((entry) => entry.read)
          .map((entry) => entry.url)
      : [];
  return {
    type: "nostr",
    filters: [{ kinds: [...NOTIFICATION_KINDS], "#p": [viewer] }],
    // settle 後の空リストは永久に 0 本で待たず fallback へ落とす。
    relays: readRelays.length > 0 ? readRelays : [...fallback],
  };
};

/**
 * id で指したものは id で、住所で指したもの（記事・リストなど）は書いた人と `d` で引く。
 * 住所は同じ kind・同じ人ごとに 1 つのフィルタにまとめる —— kind ごとにまとめると、
 * 別の人の同じ `d` のものまで届く。
 */
export const bookmarksSource = (refs: BookmarkRefs): NostrSource => {
  const byAuthor = new Map<string, RelayFilter>();
  for (const address of refs.addresses) {
    const key = `${address.kind}:${address.pubkey}`;
    const filter = byAuthor.get(key) ?? {
      kinds: [address.kind],
      authors: [address.pubkey],
      "#d": [],
    };
    filter["#d"]?.push(address.identifier);
    byAuthor.set(key, filter);
  }
  return {
    type: "nostr",
    // 空配列は「該当なし」。何も無いときに ids ごと落とすと無制限購読になる。
    filters: [
      ...(refs.ids.length > 0 || byAuthor.size === 0
        ? [{ ids: [...refs.ids] }]
        : []),
      ...byAuthor.values(),
    ],
  };
};

export const activitySource = (target: string): NostrSource => ({
  type: "nostr",
  filters: [
    { kinds: [6, 7, 16], "#e": [target] },
    { kinds: [1], "#q": [target] },
  ],
});

export const userPostsSource = (
  pubkey: string,
  options: FetchedShow = {},
): NostrSource => ({
  type: "nostr",
  filters: [
    {
      kinds: [...withReadKinds(TIMELINE_KINDS), ...fetchedKinds(options)],
      authors: [pubkey],
    },
  ],
});

/**
 * その人の、画像・動画を添えられる投稿。リレーは「添付があるもの」で絞れないので、
 * 投稿をまとめて取り、読む側で添付の無いものを落とす。リポストは他人の添付なので取らない。
 */
export const userMediaSource = (
  pubkey: string,
  options: { chats?: boolean } = {},
): NostrSource => ({
  type: "nostr",
  filters: [
    {
      kinds: [
        1,
        PICTURE_KIND,
        VIDEO_KIND,
        SHORT_VIDEO_KIND,
        ...(options.chats ? [CHANNEL_MESSAGE_KIND] : []),
      ],
      authors: [pubkey],
    },
  ],
});

/** その人が付けたリアクション。 */
export const userReactionsSource = (pubkey: string): NostrSource => ({
  type: "nostr",
  filters: [{ kinds: [7], authors: [pubkey] }],
});

export const followListSource = (pubkey: string): NostrSource => ({
  type: "nostr",
  filters: [{ kinds: [3], authors: [pubkey], limit: 1 }],
});

/**
 * 長文記事 1 本。書き直された版も届くので、読む側で最新のものを使う。
 * `relays` は書いた人のリレーに**足す**。そこだけに絞ると、書き直した版を逃す。
 */
export const articleSource = (
  pubkey: string,
  identifier: string,
  relays?: readonly string[],
): NostrSource => ({
  type: "nostr",
  filters: [{ kinds: [LONG_FORM_KIND], authors: [pubkey], "#d": [identifier] }],
  ...(relays && relays.length > 0 ? { extraRelays: relays as RelayUrl[] } : {}),
});

/**
 * 長文記事へのコメント。著者を指定しない問い合わせなので Outbox で行き先を決められない。
 * 記事のリレーは**足す**もので、それだけに絞らない —— コメントは書いた人のリレーにあり、
 * 記事のリレーにあるとは限らない。
 */
export const articleCommentsSource = (
  pubkey: string,
  identifier: string,
  relays?: readonly string[],
): NostrSource => ({
  type: "nostr",
  filters: [
    {
      kinds: [COMMENT_KIND],
      "#A": [`${LONG_FORM_KIND}:${pubkey}:${identifier}`],
    },
  ],
  ...(relays && relays.length > 0 ? { extraRelays: relays as RelayUrl[] } : {}),
});

/** その人がプロフィールの上にピン留めした投稿の一覧（最新の版だけ）。 */
export const pinnedNotesSource = (pubkey: string): NostrSource => ({
  type: "nostr",
  filters: [{ kinds: [PINNED_NOTES_KIND], authors: [pubkey], limit: 1 }],
});

/** その人のリストすべて。古い版も届くので、読む側で `latestFollowSets` を通す。 */
export const followSetsSource = (pubkey: string): NostrSource => ({
  type: "nostr",
  filters: [{ kinds: [FOLLOW_SET_KIND], authors: [pubkey] }],
});

export const followSetSource = (
  pubkey: string,
  identifier: string,
): NostrSource => ({
  type: "nostr",
  filters: [
    { kinds: [FOLLOW_SET_KIND], authors: [pubkey], "#d": [identifier] },
  ],
});

/**
 * その人が入っているリスト。書いた人が分からないので Outbox で行き先を決められ
 * ない。NIP-65 は「`p` で指した相手の読み込みリレーにも送る」を求めているので、
 * その人の読み込みリレーで待つ。リレーがまだ分からない間は張らない。
 */
export const followSetsIncludingSource = (
  pubkey: string,
  relays: readonly RelayUrl[],
): NostrSource | undefined =>
  relays.length > 0
    ? {
        type: "nostr",
        filters: [{ kinds: [FOLLOW_SET_KIND], "#p": [pubkey], limit: 200 }],
        relays: [...relays],
      }
    : undefined;

/**
 * リストに入っている人の投稿。`members` が `undefined`（リストがまだ届いて
 * いない）の間は張らない。0 人なら `authors: []`（該当者なし）のまま渡す。
 */
export const followSetPostsSource = (
  members: readonly string[] | undefined,
  options: FetchedShow = {},
): NostrSource | undefined =>
  members === undefined
    ? undefined
    : {
        type: "nostr",
        filters: [
          {
            kinds: [...withReadKinds(TIMELINE_KINDS), ...fetchedKinds(options)],
            authors: [...new Set(members)],
          },
        ],
      };

export const followersSource = (pubkey: string): NostrSource => ({
  type: "nostr",
  filters: [{ kinds: [3], "#p": [pubkey] }],
});

/*
 * NIP-28 のチャンネル。著者で行き先が決まらないので、どれもリレーを明示して読む。
 * リレーがまだ 1 本も分からないうちは `undefined`（購読を張らない）。空配列を
 * 渡すと「0 本の明示指定」になり、何も届かないまま終わる。
 */
const withRelays = (
  filters: NostrSource["filters"],
  relays: readonly RelayUrl[],
): NostrSource | undefined =>
  relays.length > 0
    ? { type: "nostr", filters, relays: [...relays] }
    : undefined;

/** チャンネルそのもの（kind:40）と、その情報の書き換え（kind:41）。 */
export const channelSource = (
  channelId: string,
  relays: readonly RelayUrl[],
): NostrSource | undefined =>
  withRelays(
    [
      { ids: [channelId] },
      { kinds: [CHANNEL_METADATA_KIND], "#e": [channelId] },
    ],
    relays,
  );

export const channelMessagesSource = (
  channelId: string,
  relays: readonly RelayUrl[],
): NostrSource | undefined =>
  withRelays([{ kinds: [CHANNEL_MESSAGE_KIND], "#e": [channelId] }], relays);

/**
 * チャット内のミュート（kind:43・44）。チャンネルのリレーにあるものを全部取る。
 * 並んでいる発言の id で絞ると、発言が届くたびに条件が変わり、購読を張り直す
 * ことになる。kind:43・44 は数が少ない（yabu.me で全期間 100 件に満たない）。
 */
export const chatModerationSource = (
  relays: readonly RelayUrl[],
): NostrSource | undefined =>
  withRelays(
    [
      {
        kinds: [CHANNEL_HIDE_MESSAGE_KIND, CHANNEL_MUTE_USER_KIND],
        limit: 500,
      },
    ],
    relays,
  );

/** いくつかのチャンネルの情報。`ids` が空なら何も取らない。 */
export const channelsSource = (
  channelIds: readonly string[],
  relays: readonly RelayUrl[],
): NostrSource | undefined =>
  channelIds.length > 0
    ? withRelays(
        [
          { kinds: [CHANNEL_CREATE_KIND], ids: [...channelIds] },
          { kinds: [CHANNEL_METADATA_KIND], "#e": [...channelIds] },
        ],
        relays,
      )
    : undefined;

/**
 * 最近アクティブなチャンネルを見つけるための、直近の発言。件数に上限を切る ——
 * 動いているチャンネルを知るのが目的で、発言そのものは読まない。
 */
export const recentChannelMessagesSource = (
  relays: readonly RelayUrl[],
  since: number,
): NostrSource | undefined =>
  withRelays([{ kinds: [CHANNEL_MESSAGE_KIND], since, limit: 500 }], relays);

/**
 * すべてのチャンネルから探すときの、チャンネルとその情報の書き換え。リレーへの
 * 負荷を抑えるため件数に上限を切り、呼び出し側は探す表示に入ったときに一度だけ
 * 張る。絞り込みは画面の側で行い、打つたびに問い合わせない。
 */
export const allChannelsSource = (
  relays: readonly RelayUrl[],
): NostrSource | undefined =>
  withRelays(
    [
      { kinds: [CHANNEL_CREATE_KIND], limit: 1000 },
      { kinds: [CHANNEL_METADATA_KIND], limit: 1000 },
    ],
    relays,
  );
