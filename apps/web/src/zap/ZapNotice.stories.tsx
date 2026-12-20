import type { NostrEvent } from "@streets/core/nostr/event";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import type { EventSize } from "../note/Event";
import { EventSceneProvider } from "../storybook/EventScene";
import { createStoryAuthor } from "../storybook/story-events";
import { zapReceipt } from "./story-zaps";
import ZapNotice from "./ZapNotice";

const me = createStoryAuthor(11, { name: "me", displayName: "わたし" });
const bob = createStoryAuthor(22, { name: "bob", displayName: "ぼぶ" });
const mine = me.note("Zap の通知を作りました。");

const receipt = (options: {
  sats: number;
  message?: string;
  target?: NostrEvent;
}) => zapReceipt({ ...options, sender: bob, recipient: me.pubkey });

type Args = { receipt: NostrEvent; size: EventSize; width: number };

const meta = {
  title: "Zap/通知",
  component: (props: Args) => (
    <EventSceneProvider
      scene={{ events: [me.profile(), bob.profile(), mine, props.receipt] }}
    >
      <div class="bg-primary" style={{ width: `${props.width}px` }}>
        <ZapNotice receipt={props.receipt} size={props.size} />
      </div>
    </EventSceneProvider>
  ),
  args: {
    receipt: receipt({
      sats: 1000,
      message: "いつも楽しく読んでいます！",
      target: mine,
    }),
    size: "normal",
    width: 380,
  },
  argTypes: {
    size: { control: "inline-radio", options: ["normal", "compact"] },
    receipt: { control: false },
  },
} satisfies Meta<Args>;

export default meta;
type S = StoryObj<typeof meta>;

export const 一言つき: S = {};
export const 一言なし: S = {
  args: { receipt: receipt({ sats: 100, target: mine }) },
};
export const 表示密度コンパクト: S = { args: { size: "compact" } };
export const プロフィールへのZap: S = {
  args: { receipt: receipt({ sats: 21_000, message: "応援しています" }) },
};
export const 長い一言: S = {
  args: {
    receipt: receipt({
      sats: 500,
      message: "とても長い一言。".repeat(20),
      target: mine,
    }),
  },
};
export const 幅の狭いカラム: S = { args: { width: 300 } };
export const 表示密度コンパクトで幅の狭いカラム: S = {
  args: {
    size: "compact",
    width: 300,
    receipt: receipt({ sats: 1_000_000, message: "大きな Zap", target: mine }),
  },
};
