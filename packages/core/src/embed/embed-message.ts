/**
 * 埋め込みのページが、貼った先のページへ送る知らせ。古い `embed.js` を覚えたままの
 * ブラウザにも届くので、形を変えるときは新しい `type` を足し、いまの形も送り続ける。
 */
export type EmbedHeightMessage = {
  type: "streets-embed:height";
  /** カードの高さ（px）。 */
  height: number;
};

/** 高さの上限。本文は途中で畳むので、ふつうの投稿は届かない。 */
export const MAX_EMBED_HEIGHT = 4000;

/** 受け取った知らせが言う高さ。ほかの知らせや、読めない値なら undefined。 */
export const embedHeightOf = (data: unknown): number | undefined => {
  if (typeof data !== "object" || data === null) return undefined;
  const { type, height } = data as Partial<Record<string, unknown>>;
  if (type !== ("streets-embed:height" satisfies EmbedHeightMessage["type"]))
    return undefined;
  if (typeof height !== "number" || !Number.isFinite(height) || height <= 0)
    return undefined;
  return Math.min(Math.ceil(height), MAX_EMBED_HEIGHT);
};
