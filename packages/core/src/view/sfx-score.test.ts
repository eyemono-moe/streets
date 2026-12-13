import { describe, expect, it } from "vite-plus/test";
import type { SfxPack, SfxSong } from "../nostr/sfx";
import { songNotes, songRoll, soundNotes, soundSeconds } from "./sfx-score";

const song: SfxSong = {
  bpm: 120,
  loop: false,
  tracks: [
    {
      wave: "square",
      volume: 0.2,
      steps: [
        [440, 1],
        [0, 1],
        [880, 2],
      ],
    },
    {
      wave: "noise",
      volume: 0.1,
      steps: [
        [1, 0.5],
        [0, 0.5],
        [1, 0.5],
      ],
    },
  ],
  beats: 4,
  seconds: 2,
};

describe("songNotes", () => {
  it("休みを飛ばし、全トラックの音を始まる時刻の順に秒で並べる", () => {
    expect(
      songNotes(song).map((note) => [note.start, note.seconds, note.wave]),
    ).toEqual([
      [0, 0.5, "square"],
      [0, 0.25, "noise"],
      [0.5, 0.25, "noise"],
      [1, 1, "square"],
    ]);
  });
});

describe("soundNotes", () => {
  const pack: SfxPack = {
    wave: "triangle",
    volume: 0.05,
    sounds: [
      {
        name: "tab",
        steps: [
          [523.25, 0.1],
          [0, 0.05],
          [659.25, 0.1],
        ],
      },
    ],
  };
  const sound = pack.sounds[0]!;

  it("パックの波形と音量で、休みの分だけ後ろへずらして並べる", () => {
    const notes = soundNotes(pack, sound);
    expect(notes.map((note) => note.frequency)).toEqual([523.25, 659.25]);
    expect(notes[1]?.start).toBeCloseTo(0.15);
    for (const note of notes) {
      expect(note).toMatchObject({
        seconds: 0.1,
        wave: "triangle",
        volume: 0.05,
      });
    }
    expect(soundSeconds(sound)).toBeCloseTo(0.25);
  });
});

describe("songRoll", () => {
  it("トラックごとに鳴る音だけの長方形を作り、noise は下の帯に置く", () => {
    const roll = songRoll(song);
    expect(roll.tracks.map((track) => track.rects.length)).toEqual([2, 2]);
    expect(roll.drumLine).toBe(28);
    for (const rect of roll.tracks[1]!.rects) {
      expect(rect.y).toBeGreaterThanOrEqual(28);
    }
    // 高い音ほど上に置く。
    const [low, high] = roll.tracks[0]!.rects;
    expect(high!.y).toBeLessThan(low!.y);
  });

  it("同じ画素に重なる音は 1 つにまとめる", () => {
    const dense: SfxSong = {
      ...song,
      tracks: [
        {
          wave: "square",
          volume: 0.2,
          steps: Array.from({ length: 8000 }, () => [440, 0.01] as const),
        },
      ],
      beats: 80,
    };
    expect(songRoll(dense).tracks[0]!.rects.length).toBeLessThan(600);
  });
});
