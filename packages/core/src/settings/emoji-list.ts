import {
  type Mutation,
  addTagValue,
  removeTagValue,
  replaceTags,
} from "../nostr/build/draft";
import {
  type CustomEmoji,
  type EmojiSetRef,
  emojiSetAddress,
  emojiTag,
  parseEmojiSetAddress,
  parseEmojiTag,
} from "../nostr/emoji";
import type { NostrEvent } from "../nostr/event";

/**
 * 自分の絵文字（NIP-51 の kind:10030）。ピッカーに出すものをここで決める。
 * 絵文字そのものを直接持つ（`emoji` タグ）ことも、誰かが作った絵文字セット
 * （kind:30030）を参照する（`a` タグ）こともできる。
 */
export const EMOJI_LIST_KIND = 10_030;

export type EmojiList = {
  emojis: CustomEmoji[];
  sets: EmojiSetRef[];
};

/** `emoji` タグ（NIP-30）を、書かれた順にすべて拾う。 */
export const parseCustomEmojis = (
  event: NostrEvent | undefined,
): CustomEmoji[] =>
  (event?.tags ?? []).flatMap((tag) => {
    const emoji = parseEmojiTag(tag);
    return emoji ? [emoji] : [];
  });

/** kind:10030 を読む。並び順は書かれたまま（使う人が並べた順として扱う）。 */
export const parseEmojiList = (event: NostrEvent | undefined): EmojiList => {
  const sets: EmojiSetRef[] = [];
  for (const tag of event?.tags ?? []) {
    if (tag[0] !== "a") continue;
    const ref = parseEmojiSetAddress(tag[1]);
    if (!ref) continue;
    if (sets.some((other) => emojiSetAddress(other) === emojiSetAddress(ref))) {
      continue;
    }
    sets.push(ref);
  }
  return { emojis: parseCustomEmojis(event), sets };
};

/**
 * NIP-30 のショートコードに使える文字。英数字とハイフンとアンダースコアだけ
 * で、日本語や記号は使えない（`:` で囲んだ形を本文から見つけるため）。
 */
const SHORTCODE = /^[0-9a-zA-Z_-]+$/;

export const isEmojiShortcode = (value: string): boolean =>
  SHORTCODE.test(value);

/**
 * 選んだ画像のファイル名から、名前の候補を作る。使えない文字を落とすと
 * 意味の残らない名前（`ねこ-01.png` → `-01`）になるので、英字が 1 つも
 * 残らなければ諦めて空にする —— 打ってもらったほうが早い。
 */
export const emojiShortcodeFromFileName = (fileName: string): string => {
  const candidate = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[^0-9a-zA-Z_-]/g, "")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 32);
  return /[a-zA-Z]/.test(candidate) ? candidate : "";
};

export const addEmojiSet = (ref: EmojiSetRef): Mutation =>
  addTagValue(EMOJI_LIST_KIND, "a", emojiSetAddress(ref));

export const removeEmojiSet = (ref: EmojiSetRef): Mutation =>
  removeTagValue(EMOJI_LIST_KIND, "a", emojiSetAddress(ref));

/**
 * 絵文字を 1 つ足す。同じショートコードが既にあれば URL を差し替える ——
 * 同じ名前で中身が違うものが 2 つ並ぶと、どちらが送られるか読めなくなる。
 */
export const addEmoji =
  (emoji: CustomEmoji): Mutation =>
  (current) =>
    replaceTags(current, EMOJI_LIST_KIND, "emoji", (existing) => {
      const tag = emojiTag(emoji);
      return existing.some((other) => other[1] === emoji.shortcode)
        ? existing.map((other) => (other[1] === emoji.shortcode ? tag : other))
        : [...existing, tag];
    });

export const removeEmoji = (shortcode: string): Mutation =>
  removeTagValue(EMOJI_LIST_KIND, "emoji", shortcode);
