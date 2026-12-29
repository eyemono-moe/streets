import type { EmbedRef } from "@streets/core/embed/embed-path";
import {
  EMPTY_EMBED_SEED,
  type EmbedSeed,
  embedReferences,
} from "@streets/core/embed/embed-seed";
import {
  addressOfEvent,
  formatEventAddress,
  parseEventAddress,
} from "@streets/core/nostr/address";
import {
  DELETION_KIND,
  deletionTargetAddresses,
  deletionTargetIds,
} from "@streets/core/nostr/deletion";
import { type NostrEvent, verifyEvent } from "@streets/core/nostr/event";
import type { EventRef } from "@streets/core/nostr/event-refs";
import {
  BOOTSTRAP_INDEXERS,
  FALLBACK_RELAYS,
} from "@streets/core/read/default-relays";
import { matchesFilter } from "@streets/core/read/filter-match";
import type {
  RelayConnection,
  RelayFilter,
} from "@streets/core/relay/relay-connection";
import { type Connect, relaysFor } from "./entity-fetch";

type Found = EmbedSeed["events"][number];

/**
 * いくつかのリレーへ聞き、条件に合って署名の正しいものを集める。`enough` が真を返したら
 * 残りを待たない。繋がらないリレーは、時間切れまで待たずに諦める。
 */
const collect = (
  connect: Connect,
  relays: readonly string[],
  filters: RelayFilter[],
  timeoutMs: number,
  enough: (event: NostrEvent) => boolean = () => false,
): Promise<{ found: Found[]; answered: boolean }> =>
  new Promise((resolve) => {
    const found = new Map<string, Found>();
    const connections: RelayConnection[] = [];
    let pending = relays.length;
    let answered = false;
    const finish = () => {
      clearTimeout(timer);
      for (const connection of connections) connection.close();
      resolve({ found: [...found.values()], answered });
    };
    const timer = setTimeout(finish, timeoutMs);
    if (pending === 0) finish();
    for (const url of relays) {
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        pending -= 1;
        if (pending === 0) finish();
      };
      let connection: RelayConnection;
      try {
        connection = connect(url);
      } catch {
        end();
        continue;
      }
      connections.push(connection);
      connection.onClose(end);
      connection.subscribe(filters, {
        onEvent: (event) => {
          // 同じものが何本からも届く。署名を確かめるのは 1 回だけにする。
          if (found.has(event.id)) return;
          if (!filters.some((filter) => matchesFilter(event, filter))) return;
          if (!verifyEvent(event)) return;
          found.set(event.id, { event, relay: url });
          if (enough(event)) finish();
        },
        onEose: () => {
          answered = true;
          end();
        },
        onClosed: end,
      });
    }
  });

const newest = (found: readonly Found[]): Found | undefined =>
  found.reduce<Found | undefined>(
    (best, item) =>
      !best || item.event.created_at > best.event.created_at ? item : best,
    undefined,
  );

const filterOfRef = (ref: EventRef): RelayFilter[] => {
  if (ref.form === "id") return [{ ids: [ref.id] }];
  const address = parseEventAddress(ref.address);
  return address
    ? [
        {
          kinds: [address.kind],
          authors: [address.pubkey],
          "#d": [address.identifier],
        },
      ]
    : [];
};

const profileFilter = (pubkeys: readonly string[]): RelayFilter[] =>
  pubkeys.length > 0 ? [{ kinds: [0], authors: [...pubkeys] }] : [];

const deletionFilters = (event: NostrEvent): RelayFilter[] => {
  const address = addressOfEvent(event);
  const base = { kinds: [DELETION_KIND], authors: [event.pubkey] };
  return [
    { ...base, "#e": [event.id] },
    ...(address ? [{ ...base, "#a": [formatEventAddress(address)] }] : []),
  ];
};

const isDeleted = (event: NostrEvent, deletion: NostrEvent): boolean => {
  if (deletionTargetIds(deletion).includes(event.id)) return true;
  const address = addressOfEvent(event);
  return (
    address !== undefined &&
    deletion.created_at >= event.created_at &&
    deletionTargetAddresses(deletion).some(
      (target) => formatEventAddress(target) === formatEventAddress(address),
    )
  );
};

/**
 * 埋め込む投稿を描くのに要るイベントを集める。3 回まで順に聞く：投稿 → 書いた人・
 * 引用・削除依頼 → 引用された投稿の書いた人。消された投稿は中身を入れずに返す ——
 * 本文を HTML に残さない。
 */
export const fetchEmbedSeed = async (
  ref: EmbedRef,
  connect: Connect,
  timeoutMs: number,
): Promise<EmbedSeed> => {
  const hints = ref.kind === "note" ? [] : ref.relays;
  const first = await collect(
    connect,
    relaysFor(hints, FALLBACK_RELAYS),
    ref.kind === "naddr"
      ? [
          {
            kinds: [ref.eventKind],
            authors: [ref.pubkey],
            "#d": [ref.identifier],
          },
        ]
      : [{ ids: [ref.id] }],
    timeoutMs,
    () => ref.kind !== "naddr",
  );
  const target = newest(first.found);
  if (!target) return EMPTY_EMBED_SEED;

  const { refs, pubkeys } = embedReferences(target.event);
  // 削除依頼は投稿と同じリレーにあるのがふつうなので、投稿のあったリレーを先頭に置く。
  const relays = relaysFor(
    [target.relay, BOOTSTRAP_INDEXERS[0] ?? ""],
    FALLBACK_RELAYS,
  );
  const second = await collect(
    connect,
    relays,
    [
      ...deletionFilters(target.event),
      ...profileFilter(pubkeys),
      ...refs.flatMap(filterOfRef),
    ],
    timeoutMs,
  );
  const deletions = second.found.filter(
    ({ event }) => event.kind === DELETION_KIND,
  );
  if (deletions.some(({ event }) => isDeleted(target.event, event))) {
    return { events: [], deletionsChecked: true, deleted: true };
  }

  const known = new Set(
    second.found.flatMap(({ event }) =>
      event.kind === 0 ? [event.pubkey] : [],
    ),
  );
  const missing = new Set(
    second.found.flatMap(({ event }) =>
      event.kind === 0 || event.kind === DELETION_KIND
        ? []
        : embedReferences(event).pubkeys.filter((pubkey) => !known.has(pubkey)),
    ),
  );
  const third =
    missing.size > 0
      ? await collect(connect, relays, profileFilter([...missing]), timeoutMs)
      : { found: [] };

  return {
    events: [target, ...second.found, ...third.found],
    deletionsChecked: second.answered,
  };
};
