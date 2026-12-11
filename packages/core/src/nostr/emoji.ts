/**
 * NIP-30 のカスタム絵文字の `emoji` タグ。
 *
 * ```
 * ["emoji", <shortcode>, <image-url>, <emoji-set-address>]
 * ```
 *
 * - "`<shortcode>` is a name given for the emoji, which MUST be comprised of only
 *   alphanumeric characters, hyphens, and underscores."
 * - "`<image-url>` is a URL to the corresponding image file of the emoji."
 * - "`<emoji-set-address>` is an optional address pointer (`kind:pubkey:d-tag`) to the
 *   kind 30030 emoji set (NIP-51) the emoji belongs to."
 */

/** 絵文字セット（NIP-51 の kind:30030）。 */
export const EMOJI_SET_KIND = 30_030;

/** 絵文字セットを指す先。実体は別のイベントなので、指す先だけを持つ。 */
export type EmojiSetRef = {
  pubkey: string;
  identifier: string;
};

export type CustomEmoji = {
  /** `:shortcode:` の中身。同じ名前が複数あっても、ここでは落とさない。 */
  shortcode: string;
  url: string;
  /** この絵文字が入っている絵文字セット。分からなければ持たない。 */
  set?: EmojiSetRef;
};

/** `30030:<pubkey>:<identifier>` の形。壊れていれば undefined。 */
export const parseEmojiSetAddress = (
  value: string | undefined,
): EmojiSetRef | undefined => {
  if (!value) return undefined;
  const [kind, pubkey, ...rest] = value.split(":");
  if (kind !== String(EMOJI_SET_KIND) || !pubkey) return undefined;
  // identifier に `:` が入ることはあるので、3 つ目以降は繋ぎ直す。
  const identifier = rest.join(":");
  if (identifier === "") return undefined;
  return { pubkey, identifier };
};

export const emojiSetAddress = (ref: EmojiSetRef): string =>
  `${EMOJI_SET_KIND}:${ref.pubkey}:${ref.identifier}`;

/** セットが分からない絵文字は 3 要素で書く。空文字の 4 つ目を置くと、壊れた住所として読まれる。 */
export const emojiTag = (emoji: CustomEmoji): string[] =>
  emoji.set
    ? ["emoji", emoji.shortcode, emoji.url, emojiSetAddress(emoji.set)]
    : ["emoji", emoji.shortcode, emoji.url];

/**
 * `emoji` タグを読む。名前と URL が揃っているものだけを拾う。4 つ目が
 * 絵文字セットの住所として読めなければ、絵文字だけを使う —— 4 つ目は省ける
 * もので、壊れていても絵文字は描ける。
 */
export const parseEmojiTag = (
  tag: readonly string[],
): CustomEmoji | undefined => {
  if (tag[0] !== "emoji") return undefined;
  const shortcode = tag[1];
  const url = tag[2];
  if (!shortcode || !url) return undefined;
  const set = parseEmojiSetAddress(tag[3]);
  return set ? { shortcode, url, set } : { shortcode, url };
};
