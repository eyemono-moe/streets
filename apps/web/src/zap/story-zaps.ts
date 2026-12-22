import type { NostrEvent } from "@streets/core/nostr/event";
import { type StoryAuthor, createStoryAuthor } from "../storybook/story-events";

// 受け取り先のサーバー。受領（kind:9735）に署名する。
const wallet = createStoryAuthor(99, { name: "wallet" });

// 金額の部分だけを読むので、後ろは仕様書の例を縮めたもの。
const invoiceFor = (sats: number) =>
  `lnbc${sats * 10}n1pvjluezpp5qqqsyqcyq5rqwzqfqqq`;

/** `sender` が `recipient`（の投稿 `target`）へ送った Zap の受領。 */
export const zapReceipt = (options: {
  sender: StoryAuthor;
  recipient: string;
  sats: number;
  message?: string;
  target?: NostrEvent;
}): NostrEvent => {
  const request = options.sender.event({
    kind: 9734,
    content: options.message ?? "",
    tags: [
      ["relays", "wss://relay.example/"],
      ["amount", String(options.sats * 1000)],
      ["p", options.recipient],
      ...(options.target ? [["e", options.target.id]] : []),
    ],
  });
  return wallet.event({
    kind: 9735,
    content: "",
    tags: [
      ["p", options.recipient],
      ...(options.target ? [["e", options.target.id]] : []),
      ["bolt11", invoiceFor(options.sats)],
      ["description", JSON.stringify(request)],
    ],
  });
};
