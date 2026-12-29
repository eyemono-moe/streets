import type { NostrEvent } from "@streets/core/nostr/event";
import { buildQuote } from "@streets/core/nostr/quote";
import type { EventLookup } from "@streets/core/read/lookups";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { setContentWarningMode } from "../content-warning-setting";
import { alice, bob, plain, profiles } from "../note/event-stories/event-story";
import { EventSceneProvider } from "../storybook/EventScene";
import landscapeUrl from "../storybook/media-landscape.svg?no-inline";
import EmbedCard from "./EmbedCard";

const imageUrl = new URL(landscapeUrl, location.href).href;
const withImage = alice.note(`朝の港を歩いてきました。\n${imageUrl}`, [
  ["imeta", `url ${imageUrl}`, "m image/svg+xml", "dim 426x205"],
]);
const quoting = bob.event(buildQuote(plain, "これは同意。"));
const warned = alice.note("最後に犯人が分かる場面の話。", [
  ["content-warning", "映画の結末に触れています"],
]);
const long = alice.note(
  Array.from(
    { length: 40 },
    (_, i) => `${i + 1} 行目。長い投稿は途中で畳む。`,
  ).join("\n"),
);
const channel = bob.event({
  kind: 40,
  content: JSON.stringify({ name: "雑談", about: "なんでも話す場所" }),
  tags: [],
});
const unnamed = bob.event({
  kind: 30311,
  content: "",
  tags: [
    ["d", "live"],
    ["title", "年末の配信"],
  ],
});

type Props = {
  event?: NostrEvent;
  events?: readonly NostrEvent[];
  phase?: "loading" | "missing";
  width?: number;
};

/** 貼った先のページに置いた様子。まわりの余白は貼った先のもの。 */
const meta = {
  title: "イベント/ほかのサイトへの埋め込み",
  component: (props: Props) => {
    setContentWarningMode("hide");
    const lookup = (): EventLookup =>
      props.event
        ? { phase: "found", event: props.event }
        : { phase: props.phase ?? "loading" };
    return (
      <EventSceneProvider
        scene={{
          events: [
            ...profiles,
            ...(props.event ? [props.event] : []),
            ...(props.events ?? []),
          ],
        }}
      >
        <div
          class="bg-secondary p-4"
          style={{ width: `${(props.width ?? 550) + 32}px` }}
        >
          <EmbedCard lookup={lookup()} href="/nevent1example" />
        </div>
      </EventSceneProvider>
    );
  },
  globals: { viewport: { value: "column640", isRotated: false } },
} satisfies Meta<Props>;

export default meta;
type Story = StoryObj<typeof meta>;

export const 文章だけ: Story = { args: { event: plain } };

export const 画像つき: Story = { args: { event: withImage } };

export const ダーク: Story = {
  args: { event: withImage },
  globals: { colorScheme: "dark" },
};

export const 引用つき: Story = { args: { event: quoting, events: [plain] } };

/** 押すまで本文を出さない。 */
export const 閲覧注意: Story = { args: { event: warned } };

/** 続きは Streets で読む。 */
export const 長い本文: Story = { args: { event: long } };

export const チャンネル: Story = { args: { event: channel } };

export const 専用の表示が無いもの: Story = { args: { event: unnamed } };

export const 狭い幅: Story = { args: { event: withImage, width: 320 } };

export const 英語: Story = {
  args: { event: plain },
  globals: { locale: "en" },
};

export const 読み込み中: Story = { args: { phase: "loading" } };

/** 投稿が見つからない・消された。行き先のリンクは残す。 */
export const 読み込めない: Story = { args: { phase: "missing" } };
