import { schnorr } from "@noble/curves/secp256k1.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { describe, expect, it, vi } from "vite-plus/test";
import { type NostrEvent, computeEventId } from "../nostr/event";
import { FakeRelayConnection } from "../relay/fake-relay-connection";
import type { RelayFilter, RelayUrl } from "../relay/relay-connection";
import { EventStore } from "./event-store";
import { createFakeClock } from "./fake-clock";
import { IDLE_LINGER_MS } from "./relay-session";
import { RoutingTable } from "./routing-table";
import type { Scheduler } from "./scheduler";
import { FIRST_PAGE_WAIT_MS, SectionReader } from "./section-reader";
import type { SectionStatus } from "./source";
import {
  type SectionDelivery,
  type SectionHandle,
  SubscriptionManager,
} from "./subscription-manager";

// 実 EventStore は verifyEvent を通すため、PassThroughStore と違って本物の署名が要る。
const secretKey = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
const pubkey = bytesToHex(schnorr.getPublicKey(secretKey));

const signedEvent = (content: string, createdAt: number): NostrEvent => {
  const unsigned = {
    pubkey,
    created_at: createdAt,
    kind: 1,
    tags: [],
    content,
  };
  const id = computeEventId(unsigned);
  return {
    ...unsigned,
    id,
    sig: bytesToHex(schnorr.sign(hexToBytes(id), secretKey)),
  };
};

const signedDeletion = (targetId: string, createdAt: number): NostrEvent => {
  const unsigned = {
    pubkey,
    created_at: createdAt,
    kind: 5,
    tags: [["e", targetId]],
    content: "削除",
  };
  const id = computeEventId(unsigned);
  return {
    ...unsigned,
    id,
    sig: bytesToHex(schnorr.sign(hexToBytes(id), secretKey)),
  };
};

// 署名検証を通さず SectionReader だけを試すための差し替え。put() 後に get() で
// 正本を取り直すため、put() した内容を get() で返せる必要がある。
class PassThroughStore extends EventStore {
  readonly #seen = new Map<string, NostrEvent>();
  override put(event: NostrEvent): "inserted" | "duplicate" | "rejected" {
    if (this.#seen.has(event.id)) return "duplicate";
    this.#seen.set(event.id, event);
    return "inserted";
  }
  override get(id: string): NostrEvent | undefined {
    return this.#seen.get(id);
  }
}

const event = (id: string, createdAt: number): NostrEvent => ({
  id,
  pubkey: "alice",
  created_at: createdAt,
  kind: 1,
  tags: [],
  content: id,
  sig: "sig",
});

// scheduler は既定で偽タイマーにする。実タイマーだと listener 未登録の大半の
// テストでも 16ms の setTimeout が残り続け、今は無害でも将来 listener を
// 張るテストを足したときに決定的でなくなる事故を先回りして防ぐ。
const setup = (
  relayUrls = ["wss://a/"],
  scheduler: Scheduler = createFakeClock(),
  maxItems?: number,
) => {
  const relays = new Map<string, FakeRelayConnection>();
  const store = new PassThroughStore();
  const managerClock = createFakeClock();
  const manager = new SubscriptionManager({
    store,
    routing: new RoutingTable(store),
    connect: (url) => {
      const relay = new FakeRelayConnection(url);
      relays.set(url, relay);
      return relay;
    },
    fallbackRelays: ["wss://fallback/"],
    scheduler: managerClock,
  });
  const reader = new SectionReader({
    source: { type: "nostr", filters: [{ kinds: [1] }], relays: relayUrls },
    order: "created-at-desc",
    store,
    manager,
    scheduler,
    maxItems,
  });
  return {
    relays,
    store,
    manager,
    managerClock,
    reader,
    relay: () => relays.get(relayUrls[0]),
  };
};

// Stub the manager entirely so tests can drive `delivery.onPlanChanged`
// directly, instead of going through a real SubscriptionManager (which has no
// way yet to produce a re-plan itself).
const startReaderWithRelays = (relayUrls: RelayUrl[], pageSize?: number) => {
  let delivery!: SectionDelivery;
  const manager = {
    subscribe: (
      _filters: RelayFilter[],
      _relays: RelayUrl[] | undefined,
      d: SectionDelivery,
    ): SectionHandle => {
      delivery = d;
      return {
        initialPlan: {
          relays: relayUrls,
          unroutableAuthors: 0,
          uncoveredAuthors: 0,
        },
        fetchPage: async () => ({ relays: [] }),
        close: () => {},
      };
    },
  } as unknown as SubscriptionManager;

  const clock = createFakeClock();
  const store = new EventStore({ scheduler: clock });
  const reader = new SectionReader({
    source: { type: "nostr", filters: [{ kinds: [1] }], relays: relayUrls },
    order: "created-at-desc",
    store,
    manager,
    scheduler: clock,
    pageSize,
  });

  const statuses: SectionStatus[] = [];
  reader.subscribe(() => statuses.push(reader.status));

  reader.start();

  return { reader, delivery, statuses, clock, store };
};

describe("SectionReader", () => {
  it("表示中のイベントを削除依頼で隠し、依頼の巻き戻しで同じセクションへ戻す", () => {
    // 捕まえる変異: hide/show 通知を購読しない (削除依頼後も表示に残る、または巻き戻し後も消えたままになる)。
    const { reader, delivery, store } = startReaderWithRelays([
      "wss://a/" as RelayUrl,
    ]);
    const target = signedEvent("target before deletion", 100);
    store.put(target, "wss://a/" as RelayUrl);
    delivery.onEvent(target.id, "wss://a/" as RelayUrl);
    expect(reader.items).toEqual([target]);

    const deletion = signedDeletion(target.id, 200);
    store.put(deletion, "wss://a/" as RelayUrl);
    expect(reader.items).toEqual([]);

    store.remove(deletion.id);
    expect(reader.items).toEqual([target]);
  });

  it("削除依頼より後に届いた対象を非表示メンバーとして覚え、巻き戻しで表示する", () => {
    // 捕まえる変異: 非表示だった配信を単に捨てる (削除依頼の巻き戻し後も再配送まで対象が戻らない)。
    const { reader, delivery, store } = startReaderWithRelays([
      "wss://a/" as RelayUrl,
    ]);
    const target = signedEvent("target after deletion", 100);
    const deletion = signedDeletion(target.id, 200);
    store.put(deletion, "wss://a/" as RelayUrl);
    expect(store.put(target, "wss://a/" as RelayUrl)).toBe("hidden");

    delivery.onEvent(target.id, "wss://a/" as RelayUrl);
    expect(reader.items).toEqual([]);

    store.remove(deletion.id);
    expect(reader.items).toEqual([target]);
  });

  it("削除依頼自身はセクションの表示項目へ加えない", () => {
    // 捕まえる変異: kind:5 も通常イベントと同じく SortedEvents へ加える (削除依頼カードが混ざる)。
    const { reader, delivery, store } = startReaderWithRelays([
      "wss://a/" as RelayUrl,
    ]);
    const deletion = signedDeletion("f".repeat(64), 200);
    store.put(deletion, "wss://a/" as RelayUrl);

    delivery.onEvent(deletion.id, "wss://a/" as RelayUrl);

    expect(reader.items).toEqual([]);
  });

  it("複数の配信をまとめて 1 回だけ通知する", () => {
    // 捕まえる変異: バッチをやめて同期通知に戻す (3 回呼ばれる)。デバウンスへの
    // 変異はここでは捕まらない — 3 回とも同期発火で now が進まず、バッチと
    // デバウンスが同じ発火時刻を計算してしまう。デバウンスを捕まえるのは
    // 次のテスト「窓より短い間隔で流れ続けても通知が止まらない」の方。
    const clock = createFakeClock();
    const { relay, reader } = setup(undefined, clock);
    const listener = vi.fn();
    reader.subscribe(listener);
    reader.start();
    listener.mockClear();

    // 「別々の配信」が本質。リレーは1イベント1メッセージで送るため、実配信でも1件ずつ別タスクで届く。
    relay()?.emitEvent(0, event("a", 300));
    relay()?.emitEvent(0, event("b", 200));
    relay()?.emitEvent(0, event("c", 100));

    expect(listener).not.toHaveBeenCalled();

    clock.advance(16);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(reader.items.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("窓より短い間隔で流れ続けても通知が止まらない (デバウンスではない)", () => {
    // 捕まえる変異: #notify() を「毎回 clearTimeout して張り直す」デバウンスに
    // する (窓が永久に更新され 1 回も発火しない)。同期的に連発するだけでは
    // 捕まらない — fake clock の now は advance() でしか進まず両者が同じ発火
    // 時刻を計算するため、窓 (16ms) より短い間隔で実際に時計を進めながら流す。
    const clock = createFakeClock();
    const { relay, reader } = setup(undefined, clock);
    const listener = vi.fn();
    reader.subscribe(listener);
    reader.start();
    listener.mockClear();

    for (let i = 0; i < 5; i += 1) {
      relay()?.emitEvent(0, event(`n-${i}`, 1000 + i));
      if (i < 4) clock.advance(10);
    }

    expect(listener).toHaveBeenCalled();
  });

  it("通知より前でも items は同期的に正しい", () => {
    // 捕まえる変異: items の更新まで遅延させる
    const clock = createFakeClock();
    const { relay, reader } = setup(undefined, clock);
    reader.start();

    relay()?.emitEvent(0, event("a", 300));

    // クロックを進めていないので通知はまだ出ていないが、直接読めば見える。
    expect(reader.items.map((e) => e.id)).toEqual(["a"]);
  });

  it("上限で弾かれたイベントは通知を積まない", () => {
    // 捕まえる変異: add() の戻り値を無視して常に通知を積む
    const clock = createFakeClock();
    const { relay, reader } = setup(undefined, clock, 3);
    reader.start();

    for (let i = 0; i < 3; i += 1) {
      relay()?.emitEvent(0, event(`note-${i}`, 1000 + i));
    }
    clock.advance(16);

    const listener = vi.fn();
    reader.subscribe(listener);
    relay()?.emitEvent(0, event("ancient", 1));
    clock.advance(16);

    expect(listener).not.toHaveBeenCalled();
  });

  it("stop() は保留中の通知を破棄する", () => {
    // 捕まえる変異: stop() で clearTimeout を忘れる
    const clock = createFakeClock();
    const { relay, reader } = setup(undefined, clock);
    const listener = vi.fn();
    reader.subscribe(listener);
    reader.start();
    listener.mockClear();

    relay()?.emitEvent(0, event("a", 300));
    reader.stop();
    clock.advance(16);

    expect(listener).not.toHaveBeenCalled();
  });

  it("stop() は保持していたイベントも捨てる", () => {
    // 捕まえる変異: stop() で #events.clear() を呼ばない。前回分が残ると
    // 再 start() 直後が "streaming" になり、同じ id の再配信が重複ガードに握りつぶされる。
    const clock = createFakeClock();
    const { relay, reader } = setup(undefined, clock);
    reader.start();

    relay()?.emitEvent(0, event("a", 300));
    expect(reader.items.map((e) => e.id)).toEqual(["a"]);

    reader.stop();
    reader.start();

    expect(reader.status.phase).toBe("initial");
    expect(reader.items).toEqual([]);

    // 同じ id "a" を再配信しても、前回分の残留に握りつぶされず採用される。
    // 接続は猶予の間に使い回されるので、新しい購読は 2 本目。
    relay()?.emitEvent(1, event("a", 300));
    expect(reader.items.map((e) => e.id)).toEqual(["a"]);
  });

  it("starts in the initial phase before anything arrives", () => {
    const { reader } = setup();
    reader.start();

    expect(reader.status.phase).toBe("initial");
    expect(reader.items).toEqual([]);
  });

  it("reports initial phase with no incomplete block before start() is ever called", () => {
    const { reader } = setup();

    expect(reader.status.phase).toBe("initial");
    expect(reader.status.incomplete).toBeUndefined();
    expect(reader.items).toEqual([]);
  });

  it("moves to streaming once the first event arrives", () => {
    const { relay, reader } = setup();
    reader.start();

    relay()?.emitEvent(0, event("first", 100));

    expect(reader.status.phase).toBe("streaming");
    expect(reader.items.map((e) => e.id)).toEqual(["first"]);
  });

  it("settles when every relay has sent eose", () => {
    const { relay, reader } = setup();
    reader.start();

    relay()?.emitEvent(0, event("first", 100));
    relay()?.emitEose(0);

    expect(reader.status.phase).toBe("settled");
  });

  it("orders items by created_at descending", () => {
    const { relay, reader } = setup();
    reader.start();

    relay()?.emitEvent(0, event("older", 100));
    relay()?.emitEvent(0, event("newer", 200));

    expect(reader.items.map((e) => e.id)).toEqual(["newer", "older"]);
  });

  it("does not list the same event twice when two relays deliver it", () => {
    const { relays, reader } = setup(["wss://a/", "wss://b/"]);
    reader.start();

    const shared = event("shared", 100);
    relays.get("wss://a/")?.emitEvent(0, shared);
    relays.get("wss://b/")?.emitEvent(0, shared);

    expect(reader.items).toHaveLength(1);
  });

  it("counts a closed relay as unreachable", () => {
    const { relay, reader } = setup();
    reader.start();

    relay()?.emitClosed(0, "blocked: rate limited");

    expect(reader.status.incomplete?.unreachableRelays).toBe(1);
  });

  it("settles once every relay becomes unreachable, with no relays left to wait on", () => {
    const { relay, reader } = setup();
    reader.start();

    relay()?.emitClosed(0, "blocked: rate limited");

    expect(reader.status.phase).toBe("settled");
    expect(reader.status.incomplete?.unreachableRelays).toBe(1);
  });

  // 複数リレーの最初の 1 本が subscribe() 内で同期 settle すると、その時点で
  // #relays は部分的にしか埋まらず live.every(complete) が自明に真になる ——
  // その中間状態が観測者に漏れないことを確認する。
  // 捕まえる変異: #notify() のバッチをやめ即座に #emit() する。
  it("観測者は start() 途中の settled を見ない", () => {
    const clock = createFakeClock();
    const store = new EventStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => ({
        url,
        subscribe: (_filters, handlers) => {
          if (url === "wss://sync-closed/") {
            // WebSocketRelayConnection がソケット既閉時に onClosed をインラインで呼ぶのを模倣 (subscribe() が返る前に発火)。
            handlers.onClosed("socket closed");
          }
          return { close: () => {} };
        },
        publish: async () => {},
        close: () => {},
        onOpen: () => () => {},
        onClose: () => () => {},
      }),
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://sync-closed/", "wss://slow/"],
      },
      order: "created-at-desc",
      store,
      manager,
      scheduler: clock,
    });

    const phasesSeen: string[] = [];
    reader.subscribe(() => phasesSeen.push(reader.status.phase));

    reader.start();
    clock.advance(16);

    expect(phasesSeen).not.toContain("settled");
    // 通知ゼロではなく「出た通知が settled を含まない」こと — でないと「バッチが全部飲み込んだだけ」でも通る。
    expect(phasesSeen.length).toBeGreaterThan(0);
  });

  it("既定では上限なく、届いたものをすべて持つ", () => {
    // 捕まえる変異: 既定の上限を戻す（スレッドの返信やチャンネルが途中で黙って欠ける）
    const { relay, reader } = setup();
    reader.start();

    for (let i = 0; i < 1000; i += 1) {
      relay()?.emitEvent(0, event(`note-${i}`, 1000 + i));
    }

    expect(reader.items).toHaveLength(1000);
  });

  it("maxItems を渡すと、その件数まで持ち、古いものから落とす", () => {
    const { relay, reader } = setup(undefined, undefined, 5);
    reader.start();

    for (let i = 0; i < 15; i += 1) {
      relay()?.emitEvent(0, event(`note-${i}`, 1000 + i));
    }

    expect(reader.items).toHaveLength(5);
    expect(reader.items.at(-1)?.id).toBe("note-10");
  });

  it("keeps the most recently arrived items when capped in ascending order", () => {
    const relays = new Map<string, FakeRelayConnection>();
    const store = new PassThroughStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://a/"],
      },
      order: "created-at-asc",
      store,
      manager,
      maxItems: 5,
    });
    reader.start();

    for (let i = 0; i < 15; i += 1) {
      relays.get("wss://a/")?.emitEvent(0, event(`note-${i}`, 1000 + i));
    }

    // Ascending order: oldest-kept first, newest-arrived last. If the cap wrongly
    // kept the oldest arrivals instead of the most recent, this reads "note-0"/"note-4" instead.
    expect(reader.items).toHaveLength(5);
    expect(reader.items[0]?.id).toBe("note-10");
    expect(reader.items.at(-1)?.id).toBe("note-14");
  });

  it("同値の created_at は id 昇順で表示される", () => {
    // 捕まえる変異: SortedEvents を使わず安定ソートに戻す (到着順 c,a,b のまま残る)。
    const { relay, reader } = setup();
    reader.start();

    relay()?.emitEvent(0, event("c", 100));
    relay()?.emitEvent(0, event("a", 100));
    relay()?.emitEvent(0, event("b", 100));

    expect(reader.items.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("昇順表示でも同値は id 昇順のまま (reverse ではない)", () => {
    // 捕まえる変異: 昇順を toArray().reverse() で作る (同値が id 降順 c,b,a になる)。
    const relays = new Map<string, FakeRelayConnection>();
    const store = new PassThroughStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://a/"],
      },
      order: "created-at-asc",
      store,
      manager,
    });
    reader.start();

    relays.get("wss://a/")?.emitEvent(0, event("c", 100));
    relays.get("wss://a/")?.emitEvent(0, event("a", 100));
    relays.get("wss://a/")?.emitEvent(0, event("b", 100));

    expect(reader.items.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("notifies listeners when items change", () => {
    const clock = createFakeClock();
    const { relay, reader } = setup(undefined, clock);
    const listener = vi.fn();
    reader.subscribe(listener);
    reader.start();

    relay()?.emitEvent(0, event("first", 100));
    clock.advance(16);

    expect(listener).toHaveBeenCalled();
  });

  // #notify() iterates #listeners in a bare for loop, so if an earlier listener
  // throws, later ones never run for that notification -- one buggy observer
  // silently starves every other observer of updates.
  it("does not strand a later listener when an earlier listener throws", () => {
    const clock = createFakeClock();
    const { relay, reader } = setup(undefined, clock);
    const throwingListener = vi.fn(() => {
      throw new Error("boom from listener 1");
    });
    const laterListener = vi.fn();
    // Registration order matters: #listeners is a Set (insertion order), so throwingListener runs first.
    reader.subscribe(throwingListener);
    reader.subscribe(laterListener);
    reader.start();

    expect(() => {
      relay()?.emitEvent(0, event("first", 100));
      clock.advance(16);
    }).not.toThrow();

    expect(throwingListener).toHaveBeenCalled();
    expect(laterListener).toHaveBeenCalled();
  });

  it("closes every relay subscription on stop", () => {
    const { relay, reader } = setup();
    reader.start();
    reader.stop();

    expect(relay()?.subscriptions[0].closed).toBe(true);
  });

  // Connection ownership belongs to SubscriptionManager: the reader releases
  // its handle, and the manager refcounts across sections sharing the same
  // relay url to decide whether the connection actually closes. With only one
  // section on this relay, releasing its handle drops the last reference.
  it("closes the connection via the manager once the last section releases it on stop", () => {
    const { manager, managerClock, reader } = setup();
    reader.start();
    expect(manager.connectionCount).toBe(1);

    reader.stop();
    managerClock.advance(IDLE_LINGER_MS);
    expect(manager.connectionCount).toBe(0);
  });

  it("does not expose its internal items array by reference", () => {
    const { relay, reader } = setup();
    reader.start();

    relay()?.emitEvent(0, event("first", 100));
    const items = reader.items;
    items.push(event("mutated", 999));
    items.length = 0;

    expect(reader.items.map((e) => e.id)).toEqual(["first"]);
  });

  // EventStore.put returns "duplicate" for *any* caller once one section has
  // inserted the event, regardless of which section put it there -- a
  // PassThroughStore (private per-instance Set) can't expose this, only a real
  // EventStore shared across readers can (the intended usage: a deck + user column).
  it("lists an event in every section sharing a real EventStore, not just the section that inserted it first", () => {
    const sharedStore = new EventStore();
    const relays = new Map<string, FakeRelayConnection>();
    const manager = new SubscriptionManager({
      store: sharedStore,
      routing: new RoutingTable(sharedStore),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });

    const readerA = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://a/"],
      },
      order: "created-at-desc",
      store: sharedStore,
      manager,
    });
    const readerB = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://b/"],
      },
      order: "created-at-desc",
      store: sharedStore,
      manager,
    });
    readerA.start();
    readerB.start();

    const shared = signedEvent("hello from both sections", 100);
    // readerA's relay delivers first, inserting into the shared store.
    relays.get("wss://a/")?.emitEvent(0, shared);
    // readerB's relay then delivers the same event; the store returns "duplicate" and readerB silently drops it.
    relays.get("wss://b/")?.emitEvent(0, shared);

    expect(readerA.items.map((e) => e.id)).toEqual([shared.id]);
    expect(readerB.items.map((e) => e.id)).toEqual([shared.id]);
  });

  // A malicious relay can resend a forged object under a genuine id. If it
  // reached the section, it would spoof content and feed a non-number
  // created_at into the sort comparator used for the ordering (and the
  // `maxItems` eviction), corrupting it for everyone.
  it("never lists a forged object a second relay resends under a genuine event's id", () => {
    const sharedStore = new EventStore();
    const relays = new Map<string, FakeRelayConnection>();
    const manager = new SubscriptionManager({
      store: sharedStore,
      routing: new RoutingTable(sharedStore),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });

    const readerA = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://a/"],
      },
      order: "created-at-desc",
      store: sharedStore,
      manager,
    });
    const readerB = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://b/"],
      },
      order: "created-at-desc",
      store: sharedStore,
      manager,
    });
    readerA.start();
    readerB.start();

    const genuine = signedEvent("GENUINE", 100);
    relays.get("wss://a/")?.emitEvent(0, genuine);

    // relayB reuses genuine's id with a different pubkey/content/string created_at
    // and a bogus sig; EventStore.put finds the id present and rejects it.
    const forged = {
      ...genuine,
      pubkey: "ff".repeat(32),
      content: "ATTACKER CONTENT",
      // deliberately malformed to prove the type-confusion hazard
      created_at: "1700000000" as any,
      sig: "00".repeat(64),
    };
    relays.get("wss://b/")?.emitEvent(0, forged);

    // relayB never sent the genuine event, so readerB shows neither.
    expect(readerB.items).toHaveLength(0);
    expect(readerA.items[0]?.content).toBe("GENUINE");
    expect(readerA.items[0]?.pubkey).toBe(genuine.pubkey);
    expect(typeof readerA.items[0]?.created_at).toBe("number");
  });

  // An explicit `relays: []` bypasses Outbox routing entirely (see NostrSource's
  // `relays` doc comment) and asks for nothing: the manager opens no connection
  // and reports zero unroutable authors, so the section settles immediately
  // with no incomplete block (contrast with `relays: undefined` below, which does route).
  it("settles immediately with no incomplete block when the source explicitly lists zero relays", () => {
    const store = new EventStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: () => {
        throw new Error("must not open any relay for an explicit empty list");
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: { type: "nostr", filters: [{ kinds: [1] }], relays: [] },
      order: "created-at-desc",
      store,
      manager,
    });
    reader.start();

    expect(reader.status.phase).toBe("settled");
    expect(reader.status.incomplete).toBeUndefined();
  });

  // Contrast with the test above: `relays: []` (nothing named) settles quiet --
  // there's simply nowhere to watch. But relays that are all unparseable garbage
  // means "the user named places we couldn't parse", which must not vanish
  // silently: it settles with unreachableRelays > 0 so callers can tell the two apart.
  it("settles with a non-empty incomplete block when every explicit relay is unparseable, unlike an explicit empty list", () => {
    const store = new EventStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: () => {
        throw new Error("must not open any relay for an unparseable url");
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["not a url", "also not a url"],
      },
      order: "created-at-desc",
      store,
      manager,
    });
    reader.start();

    expect(reader.status.phase).toBe("settled");
    expect(reader.status.incomplete?.unreachableRelays).toBe(2);
  });

  // A live section learns its plan changed via onPlanChanged, driven directly
  // here since the real manager doesn't yet produce these.
  it("goes back to streaming when the plan gains a relay", () => {
    // リレー1 だけで settled になった後、張り直しでリレー2 が増える
    const { reader, delivery, statuses, clock } = startReaderWithRelays([
      "wss://one/",
    ]);
    delivery.onRelayComplete("wss://one/");
    expect(reader.status.phase).toBe("settled");

    delivery.onPlanChanged({
      relays: ["wss://one/", "wss://two/"],
      unroutableAuthors: 0,
      uncoveredAuthors: 0,
    });
    clock.advance(16);

    expect(reader.status.phase).not.toBe("settled");
    expect(statuses.at(-1)?.phase).not.toBe("settled");
  });

  it("keeps the completion state of relays that survive a re-plan", () => {
    const { reader, delivery } = startReaderWithRelays(["wss://one/"]);
    delivery.onRelayComplete("wss://one/");

    delivery.onPlanChanged({
      relays: ["wss://one/", "wss://two/"],
      unroutableAuthors: 0,
      uncoveredAuthors: 0,
    });
    delivery.onRelayComplete("wss://two/");

    // リレー1 の完了が引き継がれていなければ settled にならない
    expect(reader.status.phase).toBe("settled");
  });

  it("forgets a relay that the re-plan dropped", () => {
    const { reader, delivery } = startReaderWithRelays([
      "wss://one/",
      "wss://gone/",
    ]);
    delivery.onRelayUnreachable("wss://gone/");
    expect(reader.status.incomplete?.unreachableRelays).toBe(1);

    delivery.onPlanChanged({
      relays: ["wss://one/"],
      unroutableAuthors: 0,
      uncoveredAuthors: 0,
    });
    delivery.onRelayComplete("wss://one/");

    expect(reader.status.incomplete).toBeUndefined();
    expect(reader.status.phase).toBe("settled");
  });

  it("clears unreachable when the relay completes after recovering", () => {
    const { reader, delivery } = startReaderWithRelays(["wss://one/"]);
    delivery.onRelayUnreachable("wss://one/");
    expect(reader.status.incomplete?.unreachableRelays).toBe(1);

    // 再接続して EOSE が届いた
    delivery.onRelayComplete("wss://one/");

    expect(reader.status.incomplete).toBeUndefined();
    expect(reader.status.phase).toBe("settled");
  });

  it("reports uncoveredAuthors from the plan", () => {
    const { reader, delivery } = startReaderWithRelays(["wss://one/"]);

    delivery.onPlanChanged({
      relays: ["wss://one/"],
      unroutableAuthors: 2,
      uncoveredAuthors: 3,
    });
    delivery.onRelayComplete("wss://one/");

    expect(reader.status.incomplete).toEqual({
      unreachableRelays: 0,
      unroutableAuthors: 2,
      uncoveredAuthors: 3,
    });
  });

  // An explicitly empty relay list settles quiet even with `incomplete` now
  // three fields — "we looked everywhere and found nothing" holds regardless of field count.
  it("still settles with no incomplete for an explicitly empty relay list", () => {
    const { reader } = startReaderWithRelays([]);

    expect(reader.status).toEqual({ phase: "settled" });
  });

  // When the manager re-subscribes a *kept* relay because its routed authors
  // changed (not because the relay left the plan), the section must leave
  // settled and only return once the new subscription's own EOSE arrives --
  // reusing the old relay's `complete` would report settled while the fresh REQ is outstanding.
  it("投稿が並んでいる間に読み先を張り直しても、並びを変えず、最初のページを待つ状態にも戻らない", () => {
    // 捕まえる変異: 張り直しで items を空にする・ready を落とす（一覧が「読み込み中…」や
    // 古い方の取り足しの停止にちらつく）。
    const one = "wss://one/" as RelayUrl;
    const { reader, delivery, store, clock } = startReaderWithRelays([one], 20);
    const events = [signedEvent("a", 300), signedEvent("b", 200)];
    for (const event of events) {
      store.put(event, one);
      delivery.onEvent(event.id, one);
    }
    delivery.onRelayComplete(one);
    clock.advance(1_000);
    const before = reader.items.map((event) => event.id);

    delivery.onRelayRestarted(one);
    // 張り直した REQ が同じ投稿を送り直す。
    for (const event of events) delivery.onEvent(event.id, one);
    clock.advance(1_000);

    expect(reader.items.map((event) => event.id)).toEqual(before);
    expect(reader.status.phase).toBe("streaming");
    expect(reader.paging).not.toBe("waiting");
  });

  it("leaves settled when a kept relay's subscription is restarted, and returns only after the new EOSE", () => {
    const { reader, delivery } = startReaderWithRelays(["wss://one/"]);
    delivery.onRelayComplete("wss://one/");
    expect(reader.status.phase).toBe("settled");

    delivery.onRelayRestarted("wss://one/");
    expect(reader.status.phase).not.toBe("settled");

    delivery.onRelayComplete("wss://one/");
    expect(reader.status.phase).toBe("settled");
  });
});

const relayListEvent = (seed: number, tags: string[][]): NostrEvent => {
  const sk = Uint8Array.from(
    Array.from({ length: 32 }, (_, i) => ((seed + i * 7) % 255) + 1),
  );
  const unsigned = {
    pubkey: bytesToHex(schnorr.getPublicKey(sk)),
    created_at: 1_700_000_000,
    kind: 10002,
    tags,
    content: "",
  };
  const id = computeEventId(unsigned);
  return { ...unsigned, id, sig: bytesToHex(schnorr.sign(hexToBytes(id), sk)) };
};

describe("SectionReader with Outbox routing", () => {
  it("waits on the relays the routing table chose, not a hardcoded list", () => {
    const relays = new Map<string, FakeRelayConnection>();
    const store = new EventStore();
    const authorList = relayListEvent(7, [["r", "wss://chosen/", "write"]]);
    store.put(authorList, "wss://indexer/");

    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1], authors: [authorList.pubkey] }],
      },
      order: "created-at-desc",
      store,
      manager,
    });
    reader.start();

    expect(relays.has("wss://chosen/")).toBe(true);
    expect(relays.has("wss://fallback/")).toBe(false);

    relays.get("wss://chosen/")?.emitEose(0);
    expect(reader.status.phase).toBe("settled");
    expect(reader.status.incomplete).toBeUndefined();
  });

  it("reports authors it could not route", () => {
    const relays = new Map<string, FakeRelayConnection>();
    const store = new EventStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1], authors: ["f".repeat(64)] }],
      },
      order: "created-at-desc",
      store,
      manager,
    });
    reader.start();
    relays.get("wss://fallback/")?.emitEose(0);

    expect(reader.status.phase).toBe("settled");
    expect(reader.status.incomplete?.unroutableAuthors).toBe(1);
  });

  // planQuery counts *distinct* authors across all filters; this exercises that
  // composition at the SectionReader level (query-plan.test.ts only covers
  // planQuery in isolation). `relays` is omitted (not `[]`), so Outbox routing
  // applies and none of the named authors route, sending them all to fallback.
  it("reports unroutableAuthors as the number of distinct authors named across filters when relays are undefined and routing falls back", () => {
    const relays = new Map<string, FakeRelayConnection>();
    const store = new EventStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ authors: ["alice", "bob"] }, { authors: ["bob", "carol"] }],
      },
      order: "created-at-desc",
      store,
      manager,
    });
    reader.start();
    relays.get("wss://fallback/")?.emitEose(0);

    expect(reader.status.phase).toBe("settled");
    expect(reader.status.incomplete?.unroutableAuthors).toBe(3);
  });
});

describe("store が使われていないものを捨てるとき", () => {
  it("並べているものは捨てさせず、止めたら捨てさせる", () => {
    const { reader, delivery, store, clock } = startReaderWithRelays([
      "wss://a/",
    ]);
    const listed = signedEvent("listed", 100);
    const stray = signedEvent("stray", 90);
    store.put(listed, "wss://a/");
    store.put(stray, "wss://a/");
    delivery.onEvent(listed.id, "wss://a/");

    clock.advance(1001);
    store.sweep(1000);
    expect(store.get(listed.id)).toBeDefined();
    expect(store.get(stray.id)).toBeUndefined();

    reader.stop();
    store.sweep(1000);
    expect(store.get(listed.id)).toBeUndefined();
  });
});

describe("古い投稿の取り足し（pageSize）", () => {
  it("復帰時に新しい順で届いた差分は、表示中の古い投稿を押し出さない", () => {
    const { reader, delivery, store } = startReaderWithRelays(["wss://a/"], 2);
    const original = [signedEvent("old", 100), signedEvent("older", 90)];
    for (const item of original) {
      store.put(item, "wss://a/");
      delivery.onEvent(item.id, "wss://a/");
    }
    delivery.onRelayComplete("wss://a/");

    for (const [name, at] of [
      ["newest", 130],
      ["newer", 120],
      ["new", 110],
    ] as const) {
      const item = signedEvent(name, at);
      store.put(item, "wss://a/");
      delivery.onEvent(item.id, "wss://a/", true);
    }

    expect(reader.items.map((item) => item.content)).toEqual([
      "newest",
      "newer",
      "new",
      "old",
      "older",
    ]);
  });

  const setupPaged = (pageSize: number, urls: RelayUrl[] = ["wss://a/"]) => {
    const clock = createFakeClock();
    const relays = new Map<string, FakeRelayConnection>();
    const store = new PassThroughStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: { type: "nostr", filters: [{ kinds: [1] }], relays: urls },
      order: "created-at-desc",
      store,
      manager,
      scheduler: clock,
      pageSize,
    });
    reader.start();
    const relay = (url: RelayUrl = "wss://a/") =>
      relays.get(url) as FakeRelayConnection;
    // loadOlder の Promise が片付くのを待つ（マイクロタスクを回す）。
    const settle = async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
      clock.advance(16);
    };
    return { reader, relay, settle, clock };
  };

  it("最初は 1 ページぶんだけ取る（購読の filters に limit を付ける）", () => {
    const { relay } = setupPaged(2);
    expect(relay().subscriptions[0]?.filters).toEqual([
      { kinds: [1], limit: 2 },
    ]);
  });

  it("いちばん古い投稿より前を、同じリレーへ until と limit で取り足す", async () => {
    const { reader, relay, settle, clock } = setupPaged(2);
    relay().emitEvent(0, event("new", 300));
    relay().emitEvent(0, event("mid", 200));
    relay().emitEose(0);
    clock.advance(16);
    expect(reader.items.map((e) => e.id)).toEqual(["new", "mid"]);

    reader.loadOlder();
    expect(reader.paging).toBe("loading");
    expect(relay().subscriptions[1]?.filters).toEqual([
      { kinds: [1], limit: 2, until: 200 },
    ]);
    relay().emitEvent(1, event("old", 100));
    relay().emitEvent(1, event("older", 50));
    relay().emitEose(1);
    await settle();

    // 上限が 1 ページぶん広がるので、最初の 2 件は追い出されない。
    expect(reader.items.map((e) => e.id)).toEqual([
      "new",
      "mid",
      "old",
      "older",
    ]);
    expect(reader.paging).toBe("idle");
  });

  it("最初のページが揃う（EOSE）までは取り足さない", () => {
    const { reader, relay, clock } = setupPaged(2);
    relay().emitEvent(0, event("streaming", 300));
    clock.advance(16);
    reader.loadOlder();
    expect(relay().subscriptions).toHaveLength(1);
    expect(reader.paging).toBe("waiting");
  });

  it("EOSE が来なくても、待つ時間の上限を過ぎたら取り足せる", () => {
    const { reader, relay, clock } = setupPaged(2);
    relay().emitEvent(0, event("new", 300));
    relay().emitEvent(0, event("mid", 200));
    clock.advance(FIRST_PAGE_WAIT_MS);
    expect(reader.status.phase).toBe("streaming");
    expect(reader.paging).toBe("idle");

    reader.loadOlder();
    expect(reader.paging).toBe("loading");
    expect(relay().subscriptions[1]?.filters).toEqual([
      { kinds: [1], limit: 2, until: 200 },
    ]);
  });

  it("最初のページが揃った後に届いた新しい投稿は、古い投稿を押し出さない", () => {
    const { reader, relay, clock } = setupPaged(2);
    relay().emitEvent(0, event("new", 300));
    relay().emitEvent(0, event("mid", 200));
    relay().emitEose(0);
    clock.advance(16);

    relay().emitEvent(0, event("newer", 400));
    relay().emitEvent(0, event("newest", 500));
    clock.advance(16);
    expect(reader.items.map((e) => e.id)).toEqual([
      "newest",
      "newer",
      "new",
      "mid",
    ]);
  });

  it("最初のページを取っている間は、新しい 1 ページぶんに絞る", () => {
    const { reader, relay, clock } = setupPaged(2);
    relay().emitEvent(0, event("mid", 200));
    relay().emitEvent(0, event("new", 300));
    relay().emitEvent(0, event("newer", 400));
    clock.advance(16);
    expect(reader.items.map((e) => e.id)).toEqual(["newer", "new"]);
  });

  it("取り足す回数に上限は無く、500 件を超えても遡れる", async () => {
    // 捕まえる変異: 取り足しの上限を戻す（チャンネルを遡ると 500 件で「もう無い」と出る）
    const { reader, relay, settle, clock } = setupPaged(200);
    let at = 100_000;
    const page = (subscription: number) => {
      for (let i = 0; i < 200; i++) {
        at -= 1;
        relay().emitEvent(subscription, event(`note-${at}`, at));
      }
      relay().emitEose(subscription);
    };
    page(0);
    clock.advance(16);

    for (let subscription = 1; subscription <= 3; subscription++) {
      reader.loadOlder();
      page(subscription);
      await settle();
      expect(reader.paging).toBe("idle");
    }
    expect(reader.items).toHaveLength(800);
  });

  it("取り足しても何も増えなければ、もう無いとみなす", async () => {
    const { reader, relay, settle, clock } = setupPaged(2);
    relay().emitEvent(0, event("only", 300));
    relay().emitEose(0);
    clock.advance(16);

    reader.loadOlder();
    relay().emitEose(1);
    await settle();
    expect(reader.paging).toBe("exhausted");

    // もう取りに行かない。
    reader.loadOlder();
    expect(relay().subscriptions).toHaveLength(2);
  });

  it("返事をしないリレーがあれば、もう無いとせず、呼び直すと同じところを取り直す", async () => {
    // 捕まえる変異: 取れなかったページを exhausted にする（接続が切れただけで「これより前の投稿はありません」と出る）
    const { reader, relay, settle, clock } = setupPaged(2);
    relay().emitEvent(0, event("only", 300));
    relay().emitEose(0);
    clock.advance(16);

    reader.loadOlder();
    relay().emitClosed(1, "rate-limited: slow down");
    await settle();
    expect(reader.paging).toBe("failed");

    reader.loadOlder();
    expect(reader.paging).toBe("loading");
    expect(relay().subscriptions[2]?.filters).toEqual([
      { kinds: [1], limit: 2, until: 300 },
    ]);
  });

  it("同じ秒の投稿だけで 1 ページ埋まっても、もう無いとせず次の秒から取る", async () => {
    // 捕まえる変異: 増えなければ exhausted にする（同じ秒に 1 ページを超える投稿があると先へ進めない）
    const { reader, relay, settle, clock } = setupPaged(2);
    relay().emitEvent(0, event("a", 300));
    relay().emitEvent(0, event("b", 300));
    relay().emitEose(0);
    clock.advance(16);

    reader.loadOlder();
    relay().emitEvent(1, event("a", 300));
    relay().emitEvent(1, event("b", 300));
    relay().emitEose(1);
    await settle();
    expect(reader.paging).toBe("idle");

    reader.loadOlder();
    expect(relay().subscriptions[2]?.filters).toEqual([
      { kinds: [1], limit: 2, until: 299 },
    ]);
  });

  it("少なく返したリレーの区間を、ほかのリレーの古い 1 件で飛び越えない", async () => {
    // 捕まえる変異: 一覧の最古を until にする（dense の 199〜11 を取らずに 10 より前へ進む）
    const { reader, relay, settle, clock } = setupPaged(3, [
      "wss://dense/",
      "wss://sparse/",
    ]);
    relay("wss://dense/").emitEvent(0, event("d300", 300));
    relay("wss://dense/").emitEvent(0, event("d200", 200));
    relay("wss://dense/").emitEose(0);
    relay("wss://sparse/").emitEvent(0, event("s10", 10));
    relay("wss://sparse/").emitEose(0);
    clock.advance(16);
    expect(reader.items.map((e) => e.id)).toEqual(["d300", "d200", "s10"]);

    reader.loadOlder();
    expect(relay("wss://dense/").subscriptions[1]?.filters).toEqual([
      { kinds: [1], limit: 3, until: 200 },
    ]);
    relay("wss://dense/").emitEvent(1, event("d200", 200));
    relay("wss://dense/").emitEvent(1, event("d100", 100));
    relay("wss://dense/").emitEvent(1, event("d50", 50));
    relay("wss://dense/").emitEose(1);
    relay("wss://sparse/").emitEose(1);
    await settle();
    expect(reader.items.map((e) => e.id)).toEqual([
      "d300",
      "d200",
      "d100",
      "d50",
      "s10",
    ]);
    expect(reader.paging).toBe("idle");

    reader.loadOlder();
    expect(relay("wss://dense/").subscriptions[2]?.filters).toEqual([
      { kinds: [1], limit: 3, until: 50 },
    ]);
  });

  it("initialSize を指定すると、最初からその件数まで取る", () => {
    const clock = createFakeClock();
    const relays = new Map<string, FakeRelayConnection>();
    const store = new PassThroughStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://a/"],
      },
      order: "created-at-desc",
      store,
      manager,
      scheduler: clock,
      pageSize: 2,
      initialSize: 3,
    });
    reader.start();
    const relay = relays.get("wss://a/") as FakeRelayConnection;
    expect(relay.subscriptions[0]?.filters).toEqual([{ kinds: [1], limit: 3 }]);
    for (const [id, at] of [
      ["a", 400],
      ["b", 300],
      ["c", 200],
      ["d", 100],
    ] as const) {
      relay.emitEvent(0, event(id, at));
    }
    clock.advance(16);
    expect(reader.items.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("pageSize を指定しないセクションは取り足さない", () => {
    const { reader, relay } = setup();
    reader.start();
    expect(relay()?.subscriptions[0]?.filters).toEqual([{ kinds: [1] }]);
    expect(reader.paging).toBe("exhausted");
  });
});

describe("新しい投稿の取り足し（pagesNewer）", () => {
  /** 今は 10000 秒。until 1000 の時点からさかのぼって読む。 */
  const setupNewer = (pageSize = 2) => {
    const clock = createFakeClock();
    clock.advance(10_000_000);
    const relays = new Map<string, FakeRelayConnection>();
    const store = new PassThroughStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1], until: 1000 }],
        relays: ["wss://a/"],
      },
      order: "created-at-desc",
      store,
      manager,
      scheduler: clock,
      pageSize,
      pagesNewer: true,
    });
    reader.start();
    const relay = () => relays.get("wss://a/") as FakeRelayConnection;
    const settle = async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
      clock.advance(16);
    };
    // 最初のページ: 1000 と 900。密度から窓は 100 秒になる。
    relay().emitEvent(0, event("at-1000", 1000));
    relay().emitEvent(0, event("at-900", 900));
    relay().emitEose(0);
    clock.advance(16);
    return { reader, relay, settle, clock };
  };

  it("上限から、一覧の密度で見積もった窓を since・until で取る", () => {
    const { reader, relay } = setupNewer();
    expect(reader.newerPaging).toBe("idle");
    reader.loadNewer();
    expect(reader.newerPaging).toBe("loading");
    expect(relay().subscriptions[1]?.filters).toEqual([
      { kinds: [1], until: 1100, limit: 2, since: 1000 },
    ]);
  });

  it("窓を取り切ったら、その分を一覧に入れて上限を上げる", async () => {
    const { reader, relay, settle } = setupNewer();
    reader.loadNewer();
    relay().emitEvent(1, event("at-1050", 1050));
    relay().emitEose(1);
    await settle();
    expect(reader.items.map((e) => e.id)).toEqual([
      "at-1050",
      "at-1000",
      "at-900",
    ]);
    expect(reader.newerPaging).toBe("idle");

    // 次は上げた上限から、同じ幅で。
    reader.loadNewer();
    expect(relay().subscriptions[2]?.filters[0]).toMatchObject({
      since: 1100,
      until: 1200,
    });
  });

  it("limit いっぱいに返ったら入れずに窓を狭めて取り直す", async () => {
    // 捕まえる変異: 溢れた窓の新しい側を入れる（読み進める場所に穴が開く）
    const { reader, relay, settle } = setupNewer();
    reader.loadNewer();
    relay().emitEvent(1, event("at-1090", 1090));
    relay().emitEvent(1, event("at-1080", 1080));
    relay().emitEose(1);
    await settle();
    expect(reader.items.map((e) => e.id)).toEqual(["at-1000", "at-900"]);
    expect(reader.newerPaging).toBe("idle");

    reader.loadNewer();
    expect(relay().subscriptions[2]?.filters[0]).toMatchObject({
      since: 1000,
      until: 1025,
    });
  });

  it("今まで取り切ったら追いつき、もう取りに行かない", async () => {
    const { reader, relay, settle } = setupNewer();
    // 窓が今を越えるところまで進める。
    reader.loadNewer();
    relay().emitEose(1);
    await settle();
    for (let subscription = 2; reader.newerPaging === "idle"; subscription++) {
      reader.loadNewer();
      relay().emitEose(subscription);
      await settle();
    }
    expect(reader.newerPaging).toBe("caught-up");
    const count = relay().subscriptions.length;
    reader.loadNewer();
    expect(relay().subscriptions).toHaveLength(count);
  });

  it("filters が until を持たなければ、新しい方へは取り足さない", () => {
    const clock = createFakeClock();
    const store = new PassThroughStore();
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://a/"],
      },
      order: "created-at-desc",
      store,
      manager: new SubscriptionManager({
        store,
        routing: new RoutingTable(store),
        connect: (url) => new FakeRelayConnection(url),
      }),
      scheduler: clock,
      pageSize: 2,
      pagesNewer: true,
    });
    reader.start();
    expect(reader.newerPaging).toBeUndefined();
  });
});

describe("持つ件数の上限（windowSize）", () => {
  /** 1 ページ 2 件、4 件まで持つ。1 ページぶん溢れた（7 件目）ときに 4 件へ削る。 */
  const setupWindow = () => {
    const clock = createFakeClock();
    clock.advance(10_000_000);
    const relays = new Map<string, FakeRelayConnection>();
    const store = new PassThroughStore();
    const manager = new SubscriptionManager({
      store,
      routing: new RoutingTable(store),
      connect: (url) => {
        const relay = new FakeRelayConnection(url);
        relays.set(url, relay);
        return relay;
      },
      fallbackRelays: ["wss://fallback/"],
    });
    const reader = new SectionReader({
      source: {
        type: "nostr",
        filters: [{ kinds: [1] }],
        relays: ["wss://a/"],
      },
      order: "created-at-desc",
      store,
      manager,
      scheduler: clock,
      pageSize: 2,
      windowSize: 4,
    });
    reader.start();
    const relay = () => relays.get("wss://a/") as FakeRelayConnection;
    const settle = async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
      clock.advance(16);
    };
    const arrive = (...times: number[]) => {
      for (const at of times) relay().emitEvent(0, event(`at-${at}`, at));
      clock.advance(16);
    };
    relay().emitEvent(0, event("at-100", 100));
    relay().emitEvent(0, event("at-90", 90));
    relay().emitEose(0);
    clock.advance(16);
    const ids = () => reader.items.map((e) => e.id);
    return { reader, relay, settle, arrive, ids };
  };

  it("最新を見ている間に溢れたら古い側を捨て、捨てた側を until で取り直せる", () => {
    const { reader, relay, arrive, ids } = setupWindow();
    arrive(110, 120, 130, 140);
    // 6 件までは 1 ページぶんの余裕として持つ。
    expect(ids()).toHaveLength(6);
    arrive(150);
    expect(ids()).toEqual(["at-150", "at-140", "at-130", "at-120"]);
    expect(reader.paging).toBe("idle");

    reader.loadOlder();
    expect(relay().subscriptions[1]?.filters).toEqual([
      { kinds: [1], limit: 2, until: 120 },
    ]);
  });

  it("もう無いと分かった後でも、古い側を捨てたらまた取り足せる", async () => {
    const { reader, relay, settle, arrive } = setupWindow();
    reader.loadOlder();
    relay().emitEose(1);
    await settle();
    expect(reader.paging).toBe("exhausted");

    arrive(110, 120, 130, 140, 150);
    expect(reader.paging).toBe("idle");
  });

  it("奥を見ている間に溢れたら新しい側を捨て、届いた新着は一覧に入れずに数える", () => {
    const { reader, arrive, ids } = setupWindow();
    reader.setAnchor("away");
    arrive(110, 120, 130, 140, 150);
    expect(ids()).toEqual(["at-120", "at-110", "at-100", "at-90"]);
    expect(reader.newerPaging).toBe("idle");
    expect(reader.trimmedNewer).toBe(true);

    arrive(160);
    expect(ids()).toEqual(["at-120", "at-110", "at-100", "at-90"]);
    expect(reader.pendingNewer.map((e) => e.id)).toEqual(["at-160"]);
  });

  it("捨てた新しい投稿が届き直しても、新着として数えない", () => {
    // 捕まえる変異: 上限より新しいものを全部数える（張り直しのたびに札の数が跳ねる）
    const { reader, relay, arrive } = setupWindow();
    reader.setAnchor("away");
    arrive(110, 120, 130, 140, 150);
    // 購読を張り直したリレーが、最新の 1 ページを送り直す。
    relay().emitEvent(0, event("at-150", 150));
    relay().emitEvent(0, event("at-140", 140));
    arrive(160);
    expect(reader.pendingNewer.map((e) => e.id)).toEqual(["at-160"]);
  });

  it("古い方を取っている間に溢れたら、最新を見ていても新しい側を捨てる", async () => {
    // 捕まえる変異: 位置だけで捨てる側を決める（取ったばかりのページが消える）
    const { reader, relay, settle, arrive, ids } = setupWindow();
    arrive(110, 120, 130, 140);
    reader.loadOlder();
    relay().emitEvent(1, event("at-80", 80));
    relay().emitEvent(1, event("at-70", 70));
    relay().emitEose(1);
    await settle();
    expect(ids()).toEqual(["at-110", "at-100", "at-90", "at-80", "at-70"]);
    expect(reader.newerPaging).toBe("idle");
  });

  it("捨てた新しい側を loadNewer で取り直し、今に追いついたら上限を外す", async () => {
    const { reader, relay, settle, arrive, ids } = setupWindow();
    reader.setAnchor("away");
    arrive(110, 120, 130, 140, 150, 160);
    expect(reader.pendingNewer.map((e) => e.id)).toEqual(["at-160"]);

    // リレーは窓の中を新しい順に limit 件まで返す。
    const stored = [160, 150, 140, 130, 120, 110, 100, 90];
    reader.setAnchor("head");
    for (
      let subscription = 1;
      reader.newerPaging !== undefined;
      subscription++
    ) {
      reader.loadNewer();
      const filter = relay().subscriptions[subscription]?.filters[0];
      const { since = 0, until = 0, limit = 0 } = filter ?? {};
      for (const at of stored
        .filter((at) => at >= since && at <= until)
        .slice(0, limit)) {
        relay().emitEvent(subscription, event(`at-${at}`, at));
      }
      relay().emitEose(subscription);
      await settle();
    }
    expect(ids().slice(0, 5)).toEqual([
      "at-160",
      "at-150",
      "at-140",
      "at-130",
      "at-120",
    ]);
    expect(reader.pendingNewer).toEqual([]);
    expect(reader.trimmedNewer).toBe(false);

    arrive(170);
    expect(ids()[0]).toBe("at-170");
  });
});
