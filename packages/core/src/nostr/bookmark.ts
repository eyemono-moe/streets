/**
 * NIP-51 のブックマーク（kind:10003）。
 *
 * - "Bookmarks | 10003 | uncategorized, "global" list of things a user wants to save |
 *   `"e"` (kind:1 notes), `"a"` (kind:30023 articles)"
 * - 書き換えられるイベント（kind:30000〜39999）は住所 `["a", "<kind>:<pubkey>:<d>"]` で、
 *   それ以外は `["e", <id>]` で指す。NIP-51 の例は kind:1 と kind:30023 だけだが、ほかの kind も
 *   同じ指し方で入れる。住所で指すと、書き直した版をそのまま指し続けられる
 * - "When new items are added to an existing list, clients SHOULD append them to the end of
 *   the list, so they are stored in chronological order"
 * - 非公開の項目（暗号化した content）は読み書きしない。content はそのまま残す
 */
import {
  type EventAddress,
  addressOfEvent,
  formatEventAddress,
  parseEventAddress,
} from "./address";
import type { EventDraft, Mutation } from "./build/draft";
import type { NostrEvent } from "./event";

export const BOOKMARK_KIND = 10_003;

const HEX_64 = /^[0-9a-f]{64}$/;

/** そのイベントを指すタグ。 */
const bookmarkTagOf = (event: NostrEvent): [string, string] => {
  const address = addressOfEvent(event);
  return address ? ["a", formatEventAddress(address)] : ["e", event.id];
};

const draftOf = (
  current: NostrEvent | undefined,
  tags: string[][],
): EventDraft => ({
  kind: BOOKMARK_KIND,
  tags,
  content: current?.content ?? "",
});

/** 末尾に足す。入っていれば何もしない。 */
export const addBookmark =
  (event: NostrEvent): Mutation =>
  (current) => {
    const [name, value] = bookmarkTagOf(event);
    const tags = current?.tags ?? [];
    return draftOf(
      current,
      tags.some((tag) => tag[0] === name && tag[1] === value)
        ? tags
        : [...tags, [name, value]],
    );
  };

/**
 * そのイベントを指すタグをすべて外す。住所で指せるイベントを `e` で入れた古い項目も外す
 * —— 残すと、外したのにブックマークに入ったままに見える。
 */
export const removeBookmark =
  (event: NostrEvent): Mutation =>
  (current) =>
    draftOf(
      current,
      (current?.tags ?? []).filter((tag) => !pointsAt(tag, event)),
    );

const pointsAt = (tag: string[], event: NostrEvent): boolean => {
  if (tag[0] === "e") return tag[1] === event.id;
  if (tag[0] !== "a") return false;
  const address = addressOfEvent(event);
  return address !== undefined && tag[1] === formatEventAddress(address);
};

export const isBookmarked = (
  list: NostrEvent | undefined,
  event: NostrEvent,
): boolean => list?.tags.some((tag) => pointsAt(tag, event)) ?? false;

/** ブックマークが指しているもの。重なりと読めない値は落とす。 */
export type BookmarkRefs = {
  ids: readonly string[];
  addresses: readonly EventAddress[];
};

export const readBookmarks = (list: NostrEvent | undefined): BookmarkRefs => {
  const ids = new Set<string>();
  const addresses = new Map<string, EventAddress>();
  for (const [name, value] of list?.tags ?? []) {
    if (!value) continue;
    if (name === "e" && HEX_64.test(value)) ids.add(value);
    if (name === "a") {
      const address = parseEventAddress(value);
      if (address) addresses.set(formatEventAddress(address), address);
    }
  }
  return { ids: [...ids], addresses: [...addresses.values()] };
};
