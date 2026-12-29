import {
  EMBED_PATH,
  type EmbedTarget,
  embedTargetOfPath,
} from "@streets/core/embed/embed-path";
import {
  EMPTY_EMBED_SEED,
  type EmbedSeed,
  embedSeedScript,
} from "@streets/core/embed/embed-seed";
import { fetchEmbedSeed } from "./embed-seed";
import type { Connect } from "./entity-fetch";

export const isEmbedPath = (pathname: string): boolean =>
  pathname.startsWith(EMBED_PATH);

/** 投稿者が消したことが、埋め込みに出るまでの最長の時間でもある。 */
const HIT_MAX_AGE = 60 * 60;
/** 見つからなかったときは、届くのを待つ間だけ覚える。 */
const MISS_MAX_AGE = 5 * 60;
/** 1 回の問い合わせを待つ長さ。3 回まで続けて聞く。 */
const QUERY_TIMEOUT_MS = 1_500;

export type EmbedPageOptions = {
  assets: { fetch: typeof fetch };
  connect: Connect;
  /** 集めたイベントを覚える箱。HTML ごと覚えると、出し直した後に古い JS を指す。 */
  cache?: Pick<Cache, "match" | "put">;
  waitUntil: (promise: Promise<unknown>) => void;
  /** リレーへ聞いてよいか。覚えてあった分は数えない。 */
  allowFetch: () => Promise<boolean>;
};

const loadSeed = async (
  target: EmbedTarget,
  origin: string,
  { cache, connect, waitUntil, allowFetch }: EmbedPageOptions,
): Promise<EmbedSeed> => {
  const key = `${origin}${EMBED_PATH}${target.entity}?seed`;
  const cached = await cache?.match(key);
  if (cached) return cached.json<EmbedSeed>();
  if (!(await allowFetch())) return EMPTY_EMBED_SEED;
  const seed = await fetchEmbedSeed(target.ref, connect, QUERY_TIMEOUT_MS);
  const maxAge =
    seed.events.length > 0 || seed.deleted ? HIT_MAX_AGE : MISS_MAX_AGE;
  if (cache) {
    waitUntil(
      cache.put(
        key,
        Response.json(seed, {
          headers: { "cache-control": `public, max-age=${maxAge}` },
        }),
      ),
    );
  }
  return seed;
};

const BODY_END = "</body>";

/**
 * 埋め込みのページ。`embed.html` に、投稿を描くのに要るイベントを入れて返す。リレーを
 * 待つ間に JS と CSS を読み始められるよう、HTML の前半を先に送る。取れなくても
 * ページは返し、画面が自分で取りにいく。投稿を指さない URL は 404 にする。
 */
export const embedPage = async (
  request: Request,
  options: EmbedPageOptions,
): Promise<Response> => {
  const url = new URL(request.url);
  const target = embedTargetOfPath(url.pathname);
  // `/embed.html` で頼むと、静的ファイルの側が拡張子の無い URL へ飛ばしてしまう。
  const page = await options.assets.fetch(new Request(`${url.origin}/embed`));
  if (!page.ok) return page;
  if (!target) {
    return new Response(page.body, { status: 404, headers: page.headers });
  }

  const html = await page.text();
  const at = html.lastIndexOf(BODY_END);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(html.slice(0, at)));
      const seed = await loadSeed(target, url.origin, options).catch(
        () => EMPTY_EMBED_SEED,
      );
      controller.enqueue(
        encoder.encode(`${embedSeedScript(seed)}${html.slice(at)}`),
      );
      controller.close();
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // 読む人のブラウザには覚えさせない。1 時間の約束は Worker の箱だけで守る。
      "cache-control": "no-cache",
    },
  });
};
