import { CHANNEL_MESSAGE_KIND } from "./channel";
import type { NostrEvent } from "./event";

/**
 * 返信・リアクション・Zap を出すか。Zap の受領（kind:9735）の作者はウォレットのサーバーで、
 * 書いても送った人には届かない。
 */
export const canRespond = (event: NostrEvent): boolean => event.kind !== 9735;

/**
 * 返信の操作を出すか。kind:42 への返信は kind:42（NIP-28）で、kind:1 の返信ダイアログでは
 * 書けない。チャンネルの中のように返信を差し替えられるときだけ出す。
 */
export const canReply = (
  event: NostrEvent,
  options: { custom: boolean },
): boolean =>
  canRespond(event) && (event.kind !== CHANNEL_MESSAGE_KIND || options.custom);

/** ブックマークに入れられるか。kind:42 は入れない。指し方は `bookmark.ts`。 */
export const canBookmark = (event: NostrEvent): boolean =>
  event.kind !== CHANNEL_MESSAGE_KIND;

/** NIP-51 のピン留めは kind:1 の投稿を入れるリスト。ほかの kind は入れない。 */
export const canPin = (event: NostrEvent): boolean => event.kind === 1;
