import { EMBED_PATH, embedTargetOfPath } from "@streets/core/embed/embed-path";

export const isEmbedPath = (pathname: string): boolean =>
  pathname.startsWith(EMBED_PATH);

/**
 * 埋め込みのページ。どの投稿でも同じ HTML（`embed.html`）を返し、投稿は画面が URL から
 * 読んで取りにいく。投稿を指さない URL は 404 にする（画面は「読み込めませんでした」を出す）。
 */
export const embedPage = async (
  request: Request,
  assets: { fetch: typeof fetch },
): Promise<Response> => {
  const url = new URL(request.url);
  // `/embed.html` で頼むと、静的ファイルの側が拡張子の無い URL へ飛ばしてしまう。
  const page = await assets.fetch(new Request(`${url.origin}/embed`));
  if (!page.ok || embedTargetOfPath(url.pathname)) return page;
  return new Response(page.body, { status: 404, headers: page.headers });
};
