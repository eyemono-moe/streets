import { buildReaction } from "@streets/core/nostr/reaction";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { zapReceipt } from "../../zap/story-zaps";
import {
  EventStory,
  alice,
  bob,
  carol,
  eventStoryMeta,
  genericRepost,
  plain,
  scene,
} from "./event-story";

const zap = zapReceipt({
  sender: bob,
  recipient: alice.pubkey,
  sats: 1000,
  message: "いつも楽しく読んでいます！",
  target: plain,
});
const profileZap = zapReceipt({
  sender: carol,
  recipient: alice.pubkey,
  sats: 21_000,
});
const bigZap = zapReceipt({
  sender: bob,
  recipient: alice.pubkey,
  sats: 1_000_000,
  message: "とても長い一言。".repeat(20),
  target: plain,
});
const quoted = carol.quote(zap, "すごい額の Zap だ");
const reposted = genericRepost(carol, zap, true);
// 依頼の署名を壊したもの。Zap としては読めない。
const forgedRequest = {
  ...bob.event({ kind: 9734, content: "", tags: [["p", alice.pubkey]] }),
  sig: "0".repeat(128),
};
const brokenReceipt = carol.event({
  kind: 9735,
  content: "",
  tags: [
    ["p", alice.pubkey],
    ["bolt11", "lnbc10u1pvjluezpp5qqqsyqcyq5rqwzqfqqq"],
    ["description", JSON.stringify(forgedRequest)],
  ],
});

const meta = {
  ...eventStoryMeta,
  title: "イベント/Zap",
} satisfies Meta<typeof EventStory>;

export default meta;
type Story = StoryObj<typeof meta>;

// 通知の外に流れてきた Zap。受け取り先の鍵を確かめていないので、金額の横にはてなを出す。
export const 投稿へのZap: Story = {
  args: { event: zap, scene: scene(zap, plain) },
};

const reactions = [alice, carol].map((author) =>
  author.event(buildReaction(zap, { type: "like" })),
);

export const リアクションが付いた: Story = {
  args: { event: zap, scene: scene(zap, plain, ...reactions) },
};

export const 高密度: Story = {
  args: { event: zap, size: "compact", scene: scene(zap, plain) },
};

export const プロフィールへのZap: Story = {
  args: { event: profileZap, scene: scene(profileZap) },
};

export const 長い一言_幅の狭いカラム: Story = {
  args: { event: bigZap, width: 300, scene: scene(bigZap, plain) },
};

export const 引用された: Story = {
  args: { event: quoted, scene: scene(quoted, zap, plain) },
};

export const リポストされた: Story = {
  args: { event: reposted, scene: scene(reposted, zap, plain) },
};

export const 読めない受領: Story = {
  args: { event: brokenReceipt, scene: scene(brokenReceipt) },
};

export const 英語: Story = {
  args: { event: zap, scene: scene(zap, plain) },
  globals: { locale: "en" },
};
