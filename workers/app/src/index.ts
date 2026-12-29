import { connectRelay } from "@streets/core/relay/websocket-relay-connection";
import { createApp } from "./app";
import { embedPage, isEmbedPath } from "./embed-page";
import { entityPage } from "./entity-page";

const app = createApp();

/**
 * アプリの静的ファイルの前に立つ Worker。`/api/*` と埋め込みのページ、`/npub1…` などの投稿や人の
 * URL だけを受け、ほかは静的ファイルが直接返す（wrangler.jsonc の `run_worker_first`）。
 */
export default {
  fetch: async (request, env, ctx) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) return app.fetch(request, env, ctx);
    if (isEmbedPath(pathname)) return embedPage(request, env.ASSETS);
    return entityPage(request, {
      assets: env.ASSETS,
      connect: (url) => connectRelay(url),
      cache: await caches.open("entity-card"),
      waitUntil: (promise) => ctx.waitUntil(promise),
    });
  },
} satisfies ExportedHandler<Env>;
