import { CHANNEL_MESSAGE_KIND } from "../nostr/channel";
import { COMMENT_KIND } from "../nostr/comment";
import { parseContent } from "../nostr/content";
import { contentWarning } from "../nostr/content-warning";
import type { NostrEvent } from "../nostr/event";
import { LONG_FORM_KIND } from "../nostr/long-form";
import { POLL_KIND } from "../nostr/poll";
import { isProtected } from "../nostr/repost";

/** `content` がそのまま人の読む文になっている kind。ほかは JSON や暗号文などが入る。 */
const TEXT_KINDS: ReadonlySet<number> = new Set([
  1,
  20,
  21,
  22,
  CHANNEL_MESSAGE_KIND,
  POLL_KIND,
  COMMENT_KIND,
]);

/** 引用文に入れる文字数。カードを出せないときの控えなので、長い本文は途中で切る。 */
const MAX_QUOTE_LENGTH = 500;

export type EmbedHtmlInput = {
  event: NostrEvent;
  /** 投稿を指す NIP-19 の文字列。 */
  entity: string;
  /** Streets の場所（`https://streets.eyemono.moe`）。 */
  origin: string;
  authorName: string;
  /** 投稿の日時を、コピーした人の言語で書いたもの。 */
  date: string;
  /** 本文で名前を出した人の名前。 */
  nameOf: (pubkey: string) => string;
};

const escapeHtml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/**
 * 引用文に入れる本文。閲覧注意と、作者しかリレーへ出せない投稿（NIP-70）は入れない ——
 * 貼った先では隠せず、投稿者が消しても残る。
 */
const quoteText = (
  event: NostrEvent,
  nameOf: (pubkey: string) => string,
): string => {
  if (contentWarning(event) || isProtected(event)) return "";
  if (event.kind === LONG_FORM_KIND) {
    return event.tags.find((tag) => tag[0] === "title")?.[1]?.trim() ?? "";
  }
  if (!TEXT_KINDS.has(event.kind)) return "";
  const text = parseContent(event.content, event.tags)
    .map((token) => {
      switch (token.type) {
        case "text":
          return token.text;
        case "url":
          return token.url;
        case "emoji":
          return `:${token.shortcode}:`;
        case "hashtag":
          return token.raw;
        case "mention":
          // 引用した投稿は、中身が無いと読む人に何も伝わらない文字列になる。
          return token.ref.kind === "npub" || token.ref.kind === "nprofile"
            ? `@${nameOf(token.ref.pubkey)}`
            : "";
      }
    })
    .join("")
    .trim();
  const letters = Array.from(
    new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
    ({ segment }) => segment,
  );
  return letters.length > MAX_QUOTE_LENGTH
    ? `${letters.slice(0, MAX_QUOTE_LENGTH).join("")}…`
    : text;
};

/**
 * ほかのサイトに貼る HTML。形は変えない（ADR-0037）。引用文は 1 行に収める ——
 * Markdown の中に貼ると、空行で HTML が終わったことにされる。
 */
export const embedHtml = ({
  event,
  entity,
  origin,
  authorName,
  date,
  nameOf,
}: EmbedHtmlInput): string => {
  const text = escapeHtml(quoteText(event, nameOf)).replace(
    /\r\n|\r|\n/g,
    "<br>",
  );
  const name = escapeHtml(authorName).replace(/\s+/g, " ");
  return [
    `<blockquote class="streets-embed" data-streets-entity="${escapeHtml(entity)}">`,
    text && `<p>${text}</p>`,
    `&mdash; ${name} <a href="${escapeHtml(`${origin}/${entity}`)}">${escapeHtml(date)}</a>`,
    "</blockquote>\n",
    `<script async src="${escapeHtml(origin)}/embed.js"></script>`,
  ].join("");
};
