import type { Meta, StoryObj } from "storybook-solidjs-vite";
import {
  EventStory,
  alice,
  bob,
  carol,
  eventStoryMeta,
  scene,
} from "./event-story";

const appData = (identifier: string, content: unknown) =>
  bob.event({
    kind: 30_078,
    tags: [
      ["d", identifier],
      ["t", "nokakoi-sfx"],
    ],
    content: typeof content === "string" ? content : JSON.stringify(content),
  });

/** 曲仕様（nokakoi.com/docs/sfx/song/）の例。 */
const testDrive = appData("sfx-song/test-drive", {
  version: 1,
  title: "テストドライブ",
  bpm: 160,
  loop: true,
  tracks: [
    {
      wave: "square",
      volume: 0.22,
      steps: [
        [880, 0.5],
        [0, 0.5],
        [659.25, 1],
      ],
    },
    {
      wave: "square",
      volume: 0.1,
      steps: [
        [440, 0.25],
        [523.25, 0.25],
        [659.25, 0.25],
        [880, 0.25],
      ],
    },
    {
      wave: "triangle",
      volume: 0.26,
      steps: [
        [110, 0.5],
        [110, 0.5],
        [110, 0.5],
        [165, 0.5],
      ],
    },
    {
      wave: "noise",
      volume: 0.2,
      steps: [
        [1, 0.5],
        [0, 0.5],
        [1, 0.5],
        [0, 0.5],
      ],
    },
  ],
});

const SCALE = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5];

/** 32 小節ほどの、旋律・和音・ベース・ドラムがそろった曲。 */
const longSong = appData("sfx-song/long", {
  version: 1,
  title: "ながいきょく",
  bpm: 140,
  tracks: [
    {
      wave: "square",
      volume: 0.2,
      steps: Array.from({ length: 256 }, (_, i) => [
        i % 8 === 7 ? 0 : (SCALE[(i * 3) % SCALE.length] ?? 0),
        0.5,
      ]),
    },
    {
      wave: "square",
      volume: 0.1,
      steps: Array.from({ length: 64 }, (_, i) => [(SCALE[i % 4] ?? 0) / 2, 2]),
    },
    {
      wave: "triangle",
      volume: 0.25,
      steps: Array.from({ length: 128 }, (_, i) => [
        i % 2 === 0 ? 110 : 165,
        1,
      ]),
    },
    {
      wave: "noise",
      volume: 0.15,
      steps: Array.from({ length: 256 }, (_, i) => [i % 2 === 0 ? 1 : 0, 0.5]),
    },
  ],
});

/** 題名が無く、ドラムだけの曲。題名には d の名前を出す。 */
const drumsOnly = appData("sfx-song/drums", {
  version: 1,
  bpm: 120,
  tracks: [
    {
      wave: "noise",
      volume: 0.2,
      steps: [
        [1, 0.25],
        [1, 0.25],
        [0, 0.5],
        [1, 1],
      ],
    },
  ],
});

/** パック仕様（nokakoi.com/docs/sfx/）の例。 */
const defaultPack = appData("sfx-pack/8bit-default", {
  version: 1,
  title: "基本の 8-bit セット",
  wave: "square",
  volume: 0.06,
  sounds: {
    publish: [
      [523.25, 0.045],
      [659.25, 0.045],
      [783.99, 0.09],
    ],
    zap: [
      [987.77, 0.07],
      [1318.51, 0.32],
    ],
    notify: [
      [1318.51, 0.05],
      [1567.98, 0.09],
    ],
  },
});

const fullPack = appData("sfx-pack/full", {
  version: 1,
  title: "ぜんぶ入りの三角波パック",
  wave: "triangle",
  volume: 0.08,
  sounds: Object.fromEntries(
    [
      "tab",
      "select",
      "selectDown",
      "selectUp",
      "toggle",
      "press",
      "publish",
      "react",
      "zap",
      "notify",
      "error",
      "myCustomSound",
    ].map((name, i) => [name, [[SCALE[i % SCALE.length], 0.08]]]),
  ),
});

const withdrawnSong = appData("sfx-song/old", {
  version: 1,
  title: "取り下げた曲",
  tracks: [],
});
const withdrawnPack = appData("sfx-pack/old", { version: 1, sounds: {} });
const broken = appData("sfx-song/broken", "{ これは JSON ではない");
const longTitle = appData("sfx-pack/long", {
  version: 1,
  title:
    "とても長い題名のついた効果音パックで、狭いカラムでは折り返して読めるようにしたいもの",
  sounds: { tab: [[880, 0.05]] },
});

/** 効果音でない kind:30078（ほかのアプリの設定）。今までどおりの表示にする。 */
const otherApp = bob.event({
  kind: 30_078,
  tags: [["d", "some-app/settings"]],
  content: "{}",
});

const quote = alice.quote(testDrive, "曲を作ってみました。再生してみてね。");
const quotedPack = carol.quote(defaultPack, "このパックの音が好き");

const meta = {
  ...eventStoryMeta,
  title: "イベント/効果音パックと曲",
} satisfies Meta<typeof EventStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const 曲: Story = {
  args: { event: testDrive, scene: scene(testDrive) },
};

export const 長い曲: Story = {
  args: { event: longSong, scene: scene(longSong) },
};

export const ドラムだけで題名の無い曲: Story = {
  args: { event: drumsOnly, scene: scene(drumsOnly) },
};

export const パック: Story = {
  args: { event: defaultPack, scene: scene(defaultPack) },
};

/** 標準の名前を先に、それ以外を後ろに並べる。標準の名前は押す前に何の音かを出す。 */
export const 音の多いパック: Story = {
  args: { event: fullPack, scene: scene(fullPack) },
};

export const 長い題名: Story = {
  args: { event: longTitle, scene: scene(longTitle) },
};

export const 取り下げた曲: Story = {
  args: { event: withdrawnSong, scene: scene(withdrawnSong) },
};

export const 取り下げたパック: Story = {
  args: { event: withdrawnPack, scene: scene(withdrawnPack) },
};

export const 読めない中身: Story = {
  args: { event: broken, scene: scene(broken) },
};

export const 効果音でないアプリのデータ: Story = {
  args: { event: otherApp, scene: scene(otherApp) },
};

/** 投稿に貼った naddr がカードになる。引用の中からも鳴らせる。 */
export const 引用された曲: Story = {
  args: { event: quote, scene: scene(quote, testDrive) },
};

export const 引用されたパック: Story = {
  args: { event: quotedPack, scene: scene(quotedPack, defaultPack) },
};

export const 高密度: Story = {
  args: { event: testDrive, scene: scene(testDrive), size: "compact" },
};

export const 狭いカラム: Story = {
  args: { event: fullPack, scene: scene(fullPack), width: 240 },
};

export const 英語: Story = {
  args: { event: longSong, scene: scene(longSong) },
  globals: { locale: "en" },
};
