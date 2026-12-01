import type { Meta, StoryObj } from "storybook-solidjs-vite";
import NostrConnectView, { type NostrConnectStatus } from "./NostrConnectView";

// buildNostrConnectUri が作る形。権限の並びも載せ、実際の QR の細かさで見る。
const URI =
  "nostrconnect://3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d?relay=wss%3A%2F%2Fyabu.me%2F&relay=wss%3A%2F%2Fephemeral.snowflare.cc%2F&relay=wss%3A%2F%2Ftheforest.nostr1.com%2F&relay=wss%3A%2F%2Foffchain.pub%2F&secret=0123456789abcdef0123456789abcdef&perms=sign_event%3A0%2Csign_event%3A1%2Csign_event%3A3%2Csign_event%3A5%2Csign_event%3A6%2Csign_event%3A7%2Csign_event%3A16%2Csign_event%3A40%2Csign_event%3A41%2Csign_event%3A42%2Csign_event%3A43%2Csign_event%3A44%2Csign_event%3A1018%2Csign_event%3A1111%2Csign_event%3A9734%2Csign_event%3A10000%2Csign_event%3A10001%2Csign_event%3A10002%2Csign_event%3A10003%2Csign_event%3A10005%2Csign_event%3A10006%2Csign_event%3A10007%2Csign_event%3A10030%2Csign_event%3A10063%2Csign_event%3A10096%2Csign_event%3A22242%2Csign_event%3A24242%2Csign_event%3A27235%2Csign_event%3A30000%2Csign_event%3A30078%2Csign_event%3A30315%2Cnip44_encrypt%2Cnip44_decrypt%2Cnip04_decrypt&name=Streets&url=https%3A%2F%2Fstreets.eyemono.moe&image=https%3A%2F%2Fstreets.eyemono.moe%2Ficon-192.png&metadata=%7B%22name%22%3A%22Streets%22%2C%22url%22%3A%22https%3A%2F%2Fstreets.eyemono.moe%22%7D";

const meta = {
  title: "カラム/紹介とログイン/nostrconnect",
  component: (props: { status: NostrConnectStatus }) => (
    <div class="w-80 p-4">
      <NostrConnectView status={props.status} onRetry={() => {}} />
    </div>
  ),
  args: { status: { phase: "waiting", uri: URI } },
} satisfies Meta<{ status: NostrConnectStatus }>;

export default meta;
type S = StoryObj<typeof meta>;

export const 承認を待っている: S = {};
export const 読み込み直した後も待っている: S = {
  args: { status: { phase: "waiting", uri: URI, resumed: true } },
};
export const 繋がらなかった: S = { args: { status: { phase: "failed" } } };
