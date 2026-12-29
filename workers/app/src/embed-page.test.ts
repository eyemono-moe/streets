import { EMBED_SEED_ID, parseEmbedSeed } from "@streets/core/embed/embed-seed";
import type { NostrEvent } from "@streets/core/nostr/event";
import { encodeBech32 } from "@streets/core/nostr/nip19";
import { matchesFilter } from "@streets/core/read/filter-match";
import { FakeRelayConnection } from "@streets/core/relay/fake-relay-connection";
import { createFakeSigner } from "@streets/core/signer/fake-signer";
import { describe, expect, it, vi } from "vite-plus/test";
import { type EmbedPageOptions, embedPage } from "./embed-page";

const ORIGIN = "https://streets.example";
const HTML =
  '<html><head><script type="module" src="/assets/embed.js"></script></head><body><div id="root"></div></body></html>';

const alice = createFakeSigner(new Uint8Array(32).fill(1));
const bob = createFakeSigner(new Uint8Array(32).fill(2));
const sign = (
  signer: typeof alice,
  kind: number,
  content: string,
  tags: string[][] = [],
  createdAt = 100,
) =>
  signer.signEvent({ kind, pubkey: "", content, tags, created_at: createdAt });

/** 手元のイベントから、聞かれた条件に合うものを返すリレー。 */
class StoredRelay extends FakeRelayConnection {
  constructor(
    url: string,
    private readonly events: readonly NostrEvent[],
  ) {
    super(url);
  }
  override subscribe(
    ...[filters, handlers]: Parameters<FakeRelayConnection["subscribe"]>
  ) {
    const subscription = super.subscribe(filters, handlers);
    queueMicrotask(() => {
      for (const event of this.events) {
        if (filters.some((filter) => matchesFilter(event, filter))) {
          handlers.onEvent(event);
        }
      }
      handlers.onEose();
    });
    return subscription;
  }
}

const setup = (events: readonly NostrEvent[]) => {
  const saved = new Map<string, Response>();
  const connect = vi.fn((url: string) => new StoredRelay(url, events));
  const options: EmbedPageOptions = {
    assets: {
      fetch: (async (input: RequestInfo | URL) => {
        const { pathname } = new URL(new Request(input).url);
        return new Response(pathname === "/embed" ? HTML : "アプリ", {
          headers: { "content-type": "text/html" },
        });
      }) as typeof fetch,
    },
    connect,
    cache: {
      match: async (key) => saved.get(new Request(key).url)?.clone(),
      put: async (key, response) => {
        saved.set(new Request(key).url, response);
      },
    },
    waitUntil: () => {},
    allowFetch: async () => true,
  };
  return { connect, options, saved };
};

const open = async (id: string, options: EmbedPageOptions) => {
  const response = await embedPage(
    new Request(`${ORIGIN}/embed/${encodeBech32("note", id)}`),
    options,
  );
  const html = await response.text();
  const json = html.match(
    new RegExp(`id="${EMBED_SEED_ID}">(.*?)</script>`),
  )?.[1];
  return { response, html, seed: parseEmbedSeed(json) };
};
const idsOf = (seed: { events: { event: NostrEvent }[] }) =>
  seed.events.map(({ event }) => event.id).sort();

describe("embedPage", () => {
  it("投稿・書いた人・引用された投稿とその書いた人を入れて返す", async () => {
    const quoted = await sign(bob, 1, "引用される投稿");
    const post = await sign(alice, 1, "投稿", [["q", quoted.id]]);
    const profiles = await Promise.all([
      sign(alice, 0, '{"name":"alice"}'),
      sign(bob, 0, '{"name":"bob"}'),
    ]);
    const unrelated = await sign(bob, 1, "関係ない投稿");
    const { options } = setup([quoted, post, ...profiles, unrelated]);
    const { response, html, seed } = await open(post.id, options);
    expect(response.status).toBe(200);
    expect(idsOf(seed)).toEqual(
      [quoted, post, ...profiles].map(({ id }) => id).sort(),
    );
    expect(seed.deletionsChecked).toBe(true);
    expect(html.endsWith("</body></html>")).toBe(true);
  });

  it("2 回目は覚えてあるものを返し、リレーへ聞かない", async () => {
    const post = await sign(alice, 1, "投稿");
    const { connect, options, saved } = setup([post]);
    await open(post.id, options);
    connect.mockClear();
    const { seed } = await open(post.id, options);
    expect(idsOf(seed)).toEqual([post.id]);
    expect(connect).not.toHaveBeenCalled();
    expect([...saved.values()][0]?.headers.get("cache-control")).toBe(
      "public, max-age=3600",
    );
  });

  it("投稿者が消した投稿は、本文を入れない", async () => {
    const post = await sign(alice, 1, "消した投稿");
    const deletion = await sign(alice, 5, "", [["e", post.id]], 200);
    const { options } = setup([post, deletion]);
    const { html, seed } = await open(post.id, options);
    expect(seed.deleted).toBe(true);
    expect(html).not.toContain("消した投稿");
  });

  it("ほかの人の削除依頼では消えない", async () => {
    const post = await sign(alice, 1, "投稿");
    const forged = await sign(bob, 5, "", [["e", post.id]], 200);
    const { options } = setup([post, forged]);
    const { seed } = await open(post.id, options);
    expect(idsOf(seed)).toEqual([post.id]);
  });

  it("署名の合わない投稿は入れない", async () => {
    const post = await sign(alice, 1, "本物");
    const { options } = setup([{ ...post, content: "書き換えた本文" }]);
    const { html } = await open(post.id, options);
    expect(html).not.toContain("書き換えた本文");
  });

  it("聞きすぎた人にはリレーへ聞かず、空のページを返す", async () => {
    const post = await sign(alice, 1, "投稿");
    const { connect, options, saved } = setup([post]);
    const { response, seed } = await open(post.id, {
      ...options,
      allowFetch: async () => false,
    });
    expect(response.status).toBe(200);
    expect(seed.events).toEqual([]);
    expect(connect).not.toHaveBeenCalled();
    // 捕まえる変異: 空のまま覚えて、ほかの人にも配る
    expect(saved.size).toBe(0);
  });

  it("投稿を指さない URL は 404 にして、同じページで伝える", async () => {
    const { options } = setup([]);
    const response = await embedPage(
      new Request(`${ORIGIN}/embed/nevent1broken`),
      options,
    );
    expect(response.status).toBe(404);
    expect(await response.text()).toBe(HTML);
  });
});
