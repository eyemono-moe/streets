import { describe, expect, it } from "vite-plus/test";
import type { NostrEvent } from "./event";
import { noteFrequency, parseSfxEvent } from "./sfx";

const appData = (
  identifier: string | undefined,
  content: unknown,
): NostrEvent => ({
  id: "0".repeat(64),
  pubkey: "a".repeat(64),
  created_at: 1000,
  kind: 30_078,
  tags: [
    ...(identifier === undefined ? [] : [["d", identifier]]),
    ["t", "nokakoi-sfx"],
  ],
  content: typeof content === "string" ? content : JSON.stringify(content),
  sig: "0".repeat(128),
});

// 曲仕様（https://nokakoi.com/docs/sfx/song/）の「2. 形式」の例をそのまま読ませる。
// > // kind: 30078, tags: [["d", "sfx-song/test-drive"], ["t", "nokakoi-sfx"]]
const TEST_DRIVE = {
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
};

// パック仕様（https://nokakoi.com/docs/sfx/）の「2. サウンドパックの形式」の例。
// > // kind: 30078, tags: [["d", "sfx-pack/8bit-default"], ["t", "nokakoi-sfx"]]
const DEFAULT_PACK = {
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
};

describe("parseSfxEvent", () => {
  it("曲仕様の例を、4 トラック・160 BPM・ループする曲として読む", () => {
    const card = parseSfxEvent(appData("sfx-song/test-drive", TEST_DRIVE));
    expect(card).toMatchObject({
      type: "song",
      name: "test-drive",
      title: "テストドライブ",
      status: "ready",
    });
    if (card?.type !== "song" || card.status !== "ready") return;
    expect(card.value.bpm).toBe(160);
    expect(card.value.loop).toBe(true);
    expect(card.value.tracks.map((track) => track.wave)).toEqual([
      "square",
      "square",
      "triangle",
      "noise",
    ]);
    // いちばん長いトラックは 2 拍。160 BPM で 0.75 秒。
    expect(card.value.beats).toBe(2);
    expect(card.value.seconds).toBeCloseTo(0.75);
  });

  it("パック仕様の例を、標準の名前の順に並べて読む", () => {
    const card = parseSfxEvent(appData("sfx-pack/8bit-default", DEFAULT_PACK));
    expect(card).toMatchObject({
      type: "pack",
      name: "8bit-default",
      title: "基本の 8-bit セット",
      status: "ready",
      value: { wave: "square", volume: 0.06 },
    });
    if (card?.type !== "pack" || card.status !== "ready") return;
    expect(card.value.sounds.map((sound) => sound.name)).toEqual([
      "publish",
      "zap",
      "notify",
    ]);
  });

  it("sfx の接頭辞を持たない kind:30078 はカードにしない", () => {
    expect(parseSfxEvent(appData("streets/deck", {}))).toBeUndefined();
    expect(parseSfxEvent(appData(undefined, TEST_DRIVE))).toBeUndefined();
    expect(parseSfxEvent(appData("sfx-song/", TEST_DRIVE))).toBeUndefined();
    expect(
      parseSfxEvent({ ...appData("sfx-song/a", TEST_DRIVE), kind: 30_030 }),
    ).toBeUndefined();
  });

  it("題名が無ければ d の名前を題名にする", () => {
    const { title: _, ...untitled } = TEST_DRIVE;
    expect(parseSfxEvent(appData("sfx-song/test-drive", untitled))?.title).toBe(
      "test-drive",
    );
  });

  it("題名の制御文字を除き、64 文字で切る", () => {
    const card = parseSfxEvent(
      appData("sfx-song/a", {
        ...TEST_DRIVE,
        title: `a\u0000b\n${"c".repeat(100)}`,
      }),
    );
    expect(card?.title).toBe(`ab${"c".repeat(62)}`);
  });

  // > Overwriting with empty tracks withdraws the song.
  // > Overwriting with empty sounds withdraws the pack.
  it("中身を空にした版は取り下げとして読む", () => {
    expect(
      parseSfxEvent(
        appData("sfx-song/a", { version: 1, title: "曲", tracks: [] }),
      ),
    ).toEqual({ type: "song", name: "a", title: "曲", status: "withdrawn" });
    expect(
      parseSfxEvent(appData("sfx-pack/a", { version: 1, sounds: {} })),
    ).toEqual({ type: "pack", name: "a", title: "a", status: "withdrawn" });
  });

  it("JSON でない・鳴らせる音が無い・知らない版は、鳴らせないものとして読む", () => {
    expect(parseSfxEvent(appData("sfx-song/a", "{"))?.status).toBe("invalid");
    expect(
      parseSfxEvent(appData("sfx-song/a", { tracks: [{ steps: [["x", 1]] }] }))
        ?.status,
    ).toBe("invalid");
    expect(
      parseSfxEvent(appData("sfx-song/a", { ...TEST_DRIVE, version: 2 }))
        ?.status,
    ).toBe("invalid");
    expect(
      parseSfxEvent(appData("sfx-pack/a", { sounds: { tab: [[1, 0.1]] } }))
        ?.status,
    ).toBe("invalid");
  });

  // > Note names may also be accepted: ["C5", 0.045]
  it("音名で書いた音を周波数にする", () => {
    const card = parseSfxEvent(
      appData("sfx-pack/a", {
        sounds: {
          tab: [
            ["C5", 0.045],
            ["A4", 0.1],
          ],
        },
      }),
    );
    if (card?.type !== "pack" || card.status !== "ready") {
      throw new Error("パックとして読めなかった");
    }
    expect(card.value.sounds[0]?.steps).toEqual([
      [523.25, 0.045],
      [440, 0.1],
    ]);
  });

  it("読む側の上限で、トラック・音名・音の数と長さ・音量・BPM を切る", () => {
    const song = parseSfxEvent(
      appData("sfx-song/a", {
        bpm: 1000,
        tracks: Array.from({ length: 6 }, () => ({
          wave: "square",
          volume: 5,
          steps: [[440, 1]],
        })),
      }),
    );
    if (song?.type !== "song" || song.status !== "ready") {
      throw new Error("曲として読めなかった");
    }
    expect(song.value.tracks).toHaveLength(4);
    expect(song.value.bpm).toBe(300);
    expect(song.value.tracks[0]?.volume).toBe(0.3);

    const pack = parseSfxEvent(
      appData("sfx-pack/a", {
        sounds: Object.fromEntries(
          Array.from({ length: 40 }, (_, i) => [
            `s${i}`,
            Array.from({ length: 40 }, () => [440, 0.25]),
          ]),
        ),
      }),
    );
    if (pack?.type !== "pack" || pack.status !== "ready") {
      throw new Error("パックとして読めなかった");
    }
    expect(pack.value.sounds).toHaveLength(32);
    // 0.25 秒ずつで合計 4 秒まで。
    expect(pack.value.sounds[0]?.steps).toHaveLength(16);
  });

  it("noise のトラックでは 0 より大きい値を打つ（1）として読む", () => {
    const card = parseSfxEvent(
      appData("sfx-song/a", {
        tracks: [
          {
            wave: "noise",
            steps: [
              [440, 1],
              [0, 1],
            ],
          },
        ],
      }),
    );
    if (card?.type !== "song" || card.status !== "ready") {
      throw new Error("曲として読めなかった");
    }
    expect(card.value.tracks[0]?.steps).toEqual([
      [1, 1],
      [0, 1],
    ]);
  });
});

describe("noteFrequency", () => {
  it("A4 を 440Hz とする平均律で、♯・♭ と負のオクターブも読む", () => {
    expect(noteFrequency("A4")).toBe(440);
    expect(noteFrequency("C#5")).toBe(554.37);
    expect(noteFrequency("Bb3")).toBe(233.08);
    expect(noteFrequency("C-1")).toBe(8.18);
    expect(noteFrequency("H4")).toBeUndefined();
  });
});
