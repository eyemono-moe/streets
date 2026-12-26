import { TIMELINE_KINDS } from "@streets/core/deck/column-kinds";
import type { ColumnDef } from "@streets/core/deck/deck";
import type { RelayUrl } from "@streets/core/relay/relay-connection";
import { Show, onMount } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { ComposeFab, MobileTabBar } from "./deck/Nav";
import { disconnectedToast } from "./SignerDisconnectedNotice";
import { EventSceneProvider } from "./storybook/EventScene";
import { createStoryAuthor } from "./storybook/story-events";
import { NarrowToastStack, ToastStack, createAppToaster } from "./toast";
import { useToastObstacle } from "./toast-dock";
import { Mediates } from "./ui-events";
import { textInputClass } from "./ui/TextField";
import type { WriteToastMeta } from "./WriteProgressToast";

type Item = {
  type: "success" | "error" | "loading" | "info" | "warning";
  title: string;
  description?: string;
  meta?: WriteToastMeta;
  action?: { label: string; onClick: () => void };
};

type Args = {
  wide: boolean;
  items: Item[];
  /** 狭い画面で、投稿ボタンの代わりに自分の入力欄を持つカラム（チャット）を見ている。 */
  composer?: boolean;
};

const viewer = createStoryAuthor(57, { name: "me", displayName: "わたし" });
const columns: ColumnDef[] = [
  {
    id: "home",
    title: "ホーム",
    source: { kind: "followees", kinds: [...TIMELINE_KINDS] },
  },
  {
    id: "channel",
    title: "さびれたスナック",
    source: { kind: "channel", id: "a".repeat(64) },
  },
];

const Composer = () => (
  <div
    ref={useToastObstacle("above")}
    class="absolute inset-x-0 bottom-0 border-primary border-t bg-primary p-3"
  >
    <input
      class={`${textInputClass} w-full`}
      aria-label="メッセージ"
      placeholder="メッセージを入力"
    />
  </div>
);

/** 狭い画面でトーストが避けるもの。避け方は実物を測って決まるので、本物の部品を置く。 */
const NarrowScreen = (props: { composer?: boolean }) => (
  <EventSceneProvider scene={{ events: [viewer.profile()], viewer }}>
    <Mediates handle={() => true}>
      <div class="flex h-dvh flex-col bg-secondary">
        <div class="relative flex-1">
          <p class="c-secondary p-6 text-body">背後にある画面</p>
          <Show when={props.composer} fallback={<ComposeFab />}>
            <Composer />
          </Show>
        </div>
        <MobileTabBar
          columns={columns}
          temp={undefined}
          active={props.composer ? "channel" : "home"}
        />
      </div>
    </Mediates>
  </EventSceneProvider>
);

/**
 * 消えないように出したまま並べる。配列の最後が手前に来る。
 * Ark UI は最後に測ったトーストを手前の高さとみなすので、アプリと同じく 1 枚ずつ出す。
 */
const Story = (props: Args) => {
  const toaster = createAppToaster(props.wide);
  onMount(() => {
    props.items.forEach((item, i) =>
      setTimeout(
        () => toaster.create({ ...item, duration: Number.POSITIVE_INFINITY }),
        i * 100,
      ),
    );
  });
  return (
    <Show
      when={props.wide}
      fallback={
        <>
          <NarrowScreen composer={props.composer} />
          <NarrowToastStack toaster={toaster} />
        </>
      }
    >
      <div class="h-dvh bg-secondary p-6">
        <p class="c-secondary text-body">背後にある画面</p>
        <ToastStack toaster={toaster} />
      </div>
    </Show>
  );
};

const failed: Item = {
  type: "error",
  title: "リアクションに失敗しました",
  description: "どのリレーにも届きませんでした（2 本が拒否）",
};

const saved: Item = { type: "success", title: "コピーしました" };

const loginNeeded: Item = {
  type: "info",
  title: "ログインすると、リアクションができます",
};

const writing: Item = {
  type: "loading",
  title: "投稿",
  meta: {
    write: {
      label: "投稿",
      progress: {
        phase: "sending",
        relays: [
          { relay: "wss://yabu.me/" as RelayUrl, state: "accepted" },
          { relay: "wss://nos.lol/" as RelayUrl, state: "pending" },
        ],
      },
    },
  },
};

const meta = {
  title: "トースト/知らせ",
  component: Story,
  args: { wide: true, items: [failed] },
  argTypes: { items: { control: false } },
} satisfies Meta<Args>;

export default meta;
type S = StoryObj<typeof meta>;

export const 失敗: S = {};

export const 成功: S = { args: { items: [saved] } };

/** ログインしていない人が、ログインの要る操作を押した。 */
export const 案内: S = { args: { items: [loginNeeded] } };

/** できたが、うまく働かないかもしれない。 */
export const 注意: S = {
  args: {
    items: [
      {
        type: "warning",
        title: "アップロード先に追加しました",
        description:
          "media.example から応答を読み取れませんでした。画像のアップロードに失敗する可能性があります",
      },
    ],
  },
};

/** 画像を受け取らないサーバーを、アップロード先に足そうとした。 */
export const アップロード先ではない: S = {
  args: {
    items: [
      {
        type: "error",
        title: "アップロード先に足しませんでした",
        description:
          "example.com は画像のアップロード先として応答しませんでした。URL を確かめてください",
      },
    ],
  },
};

/** 古い方式（NIP-96）のアップロード先を足した。 */
export const 古い方式のアップロード先: S = {
  args: {
    items: [
      {
        type: "warning",
        title: "アップロード先に追加しました",
        description:
          "nostr.build は古い方式（NIP-96）のアップロード先です。将来的にこのアップロード先は使用できなくなる可能性があります",
      },
    ],
  },
};

/** 押すと直せる失敗には、トーストの中にボタンを置く。 */
export const 操作付き: S = {
  args: {
    items: [
      {
        type: "error",
        title: "画面の一部を読み込めませんでした",
        description:
          "新しい版が公開された直後や、通信が切れているときに起きます。再読み込みすると直ります。",
        action: { label: "再読み込み", onClick: () => {} },
      },
    ],
  },
};

/** 再読み込みの後、保存したログインの署名器が応えなかった。画面は読み取りだけで出ている。 */
export const 署名器と繋がっていない: S = {
  args: {
    wide: false,
    items: [
      {
        ...disconnectedToast(
          "署名器と繋がりませんでした。署名器のアプリが動いているか確かめて、もう一度試してください。",
        ),
        action: { label: "繋ぎ直す", onClick: () => {} },
      },
    ],
  },
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

/** 奥の 2 枚は枠だけが覗く。ポインタを乗せると広がって全部読める。 */
export const 重なり: S = { args: { items: [failed, writing, saved] } };

export const 長い理由: S = {
  args: {
    items: [
      {
        type: "error",
        title: "プロフィールの保存に失敗しました",
        description:
          "publish timed out for wss://very-long-subdomain.example-nostr-provider.com/some/path/that/keeps/going after 10000ms",
      },
    ],
  },
};

const narrow = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

/** 狭い画面では投稿ボタンの左に出る。左へ払うと消える。 */
export const 狭い画面: S = {
  args: { wide: false, items: [failed] },
  ...narrow,
};

export const 狭い画面_重なり: S = {
  args: { wide: false, items: [failed, writing, saved] },
  ...narrow,
};

/** 幅が狭いので折り返し、上へ伸びる。 */
export const 狭い画面_長い理由: S = {
  args: { wide: false, items: 長い理由.args?.items ?? [] },
  ...narrow,
};

/** 自分の入力欄を持つカラムでは、入力欄の上に幅いっぱいで出る。 */
export const 狭い画面_入力欄のあるカラム: S = {
  args: { wide: false, composer: true, items: [failed] },
  ...narrow,
};
