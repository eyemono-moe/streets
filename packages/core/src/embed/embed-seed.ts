import { addressOfNaddr, formatEventAddress } from "../nostr/address";
import { parseContent } from "../nostr/content";
import { type NostrEvent, isNostrEvent } from "../nostr/event";
import { type EventRef, idRefOfPointer } from "../nostr/event-refs";
import { quoteTargets } from "../nostr/quote";
import { GENERIC_REPOST_KIND, repostTarget } from "../nostr/repost";
import type { RelayUrl } from "../relay/relay-connection";

/**
 * 埋め込みのページに、Worker が先に取って入れておくイベント。ページはこれを読み取り層へ
 * 入れてから描くので、揃っていればリレーへ繋がない。足りないものはページが自分で取りにいく。
 */
export type EmbedSeed = {
  events: { event: NostrEvent; relay: RelayUrl }[];
  /** 削除依頼を聞いて、答えたリレーがあった。false ならページが聞き直す。 */
  deletionsChecked: boolean;
  /** 投稿者が消していた。本文は入れず、ページも取りにいかない。 */
  deleted?: boolean;
};

export const EMPTY_EMBED_SEED: Readonly<EmbedSeed> = {
  events: [],
  deletionsChecked: false,
};

/** 中身を置く `<script type="application/json">` の id。 */
export const EMBED_SEED_ID = "embed-seed";

/** 本文に `</script>` と書かれていても、そこで要素を閉じさせない。 */
export const embedSeedScript = (seed: EmbedSeed): string =>
  `<script type="application/json" id="${EMBED_SEED_ID}">${JSON.stringify(
    seed,
  ).replaceAll("<", "\\u003c")}</script>`;

/** 読めなければ空。ページが自分で取りにいく形に戻るだけで済む。 */
export const parseEmbedSeed = (json: string | null | undefined): EmbedSeed => {
  const empty = { events: [], deletionsChecked: false };
  if (!json) return empty;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return empty;
  }
  if (typeof value !== "object" || value === null) return empty;
  const { events, deletionsChecked, deleted } = value as Record<
    string,
    unknown
  >;
  if (!Array.isArray(events)) return empty;
  return {
    events: events.filter(
      (item): item is EmbedSeed["events"][number] =>
        typeof item === "object" &&
        item !== null &&
        typeof item.relay === "string" &&
        isNostrEvent(item.event),
    ),
    deletionsChecked: deletionsChecked === true,
    ...(deleted === true ? { deleted } : {}),
  };
};

/** 投稿は誰でも書けるので、本文に並べた数だけ取りにいかせない。 */
const MAX_REFS = 10;
const MAX_PUBKEYS = 20;

/** 投稿を描くのに要るほかのイベント（引用・リポスト元）と、名前を出す人。 */
export const embedReferences = (
  event: NostrEvent,
): { refs: EventRef[]; pubkeys: string[] } => {
  const refs: EventRef[] = quoteTargets(event);
  const pubkeys = [event.pubkey];
  if (event.kind === 6 || event.kind === GENERIC_REPOST_KIND) {
    const target = repostTarget(event);
    if (target) refs.push(target);
  } else {
    for (const token of parseContent(event.content, event.tags)) {
      if (token.type !== "mention") continue;
      const { ref } = token;
      switch (ref.kind) {
        case "npub":
        case "nprofile":
          pubkeys.push(ref.pubkey);
          break;
        case "note":
        case "nevent": {
          const target = idRefOfPointer(ref);
          if (target) refs.push(target);
          break;
        }
        case "naddr": {
          const address = addressOfNaddr(ref);
          if (address) {
            refs.push({
              form: "address",
              address: formatEventAddress(address),
            });
          }
          break;
        }
      }
    }
  }
  const unique = new Map(
    refs.map((ref) => [ref.form === "id" ? ref.id : ref.address, ref]),
  );
  return {
    refs: [...unique.values()].slice(0, MAX_REFS),
    pubkeys: [...new Set(pubkeys)].slice(0, MAX_PUBKEYS),
  };
};
