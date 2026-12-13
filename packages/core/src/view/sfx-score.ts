import type { SfxPack, SfxSong, SfxSongWave, SfxSound } from "../nostr/sfx";

/** 鳴らす 1 音。時刻と長さは秒。休みは含めない。 */
export type SfxNote = {
  start: number;
  seconds: number;
  frequency: number;
  wave: SfxSongWave;
  volume: number;
};

/** 曲の全トラックを、始まる時刻の順に並べる。トラックは同時に始まる。 */
export const songNotes = (song: SfxSong): SfxNote[] => {
  const beat = 60 / song.bpm;
  const notes: SfxNote[] = [];
  for (const track of song.tracks) {
    let at = 0;
    for (const [frequency, beats] of track.steps) {
      if (frequency > 0) {
        notes.push({
          start: at * beat,
          seconds: beats * beat,
          frequency,
          wave: track.wave,
          volume: track.volume,
        });
      }
      at += beats;
    }
  }
  return notes.sort((a, b) => a.start - b.start);
};

export const soundNotes = (pack: SfxPack, sound: SfxSound): SfxNote[] => {
  const notes: SfxNote[] = [];
  let at = 0;
  for (const [frequency, seconds] of sound.steps) {
    if (frequency > 0) {
      notes.push({
        start: at,
        seconds,
        frequency,
        wave: pack.wave,
        volume: pack.volume,
      });
    }
    at += seconds;
  }
  return notes;
};

export const soundSeconds = (sound: SfxSound): number =>
  sound.steps.reduce((sum, [, seconds]) => sum + seconds, 0);

/** ロールの座標系。横は曲の長さ、縦は音の高さ（下の帯は noise）。 */
export const ROLL_WIDTH = 1000;
export const ROLL_HEIGHT = 36;

export type RollRect = { x: number; y: number; width: number; height: number };

export type SongRoll = {
  /** トラックの並びと同じ順。 */
  tracks: { wave: SfxSongWave; rects: RollRect[] }[];
  /** 小節の区切りの横位置。 */
  bars: number[];
  /** 音程と noise の帯の境目。両方あるときだけ。 */
  drumLine?: number;
};

const midiOf = (frequency: number) =>
  Math.round(69 + 12 * Math.log2(frequency / 440));

/**
 * 曲を縦 36 の帯に縮めて描くための長方形。音の高さは曲が使う範囲に合わせて伸ばし、
 * 狭くても 1 オクターブは取る（低い音だけの曲が帯いっぱいに暴れないように）。
 * 何千音もある曲で同じ画素に重なる長方形は 1 つにまとめる。
 */
export const songRoll = (song: SfxSong): SongRoll => {
  const total = Math.max(song.beats, 0.01);
  const pitches = song.tracks
    .filter((track) => track.wave !== "noise")
    .flatMap((track) => track.steps)
    .filter(([frequency]) => frequency > 0)
    .map(([frequency]) => midiOf(frequency));
  const hasPitch = pitches.length > 0;
  const hasNoise = song.tracks.some(
    (track) => track.wave === "noise" && track.steps.some(([hit]) => hit > 0),
  );

  let low = hasPitch ? Math.min(...pitches) - 1 : 54;
  let high = hasPitch ? Math.max(...pitches) + 1 : 78;
  if (high - low < 12) {
    const middle = Math.round((low + high) / 2);
    low = middle - 6;
    high = middle + 6;
  }
  const span = high - low;

  const drumHeight = hasNoise ? (hasPitch ? 8 : ROLL_HEIGHT) : 0;
  const pitchTop = hasNoise ? 2 : 2.5;
  const pitchHeight = hasNoise ? (hasPitch ? 23 : 0) : 31;

  const barStep = total > 128 ? 16 : total > 64 ? 8 : 4;
  const bars: number[] = [];
  for (let beat = barStep; beat < total; beat += barStep) {
    bars.push((beat / total) * ROLL_WIDTH);
  }

  const tracks = song.tracks.map((track, index) => {
    const rects: RollRect[] = [];
    const seen = new Set<number>();
    let at = 0;
    for (const [frequency, beats] of track.steps) {
      if (frequency > 0) {
        const x = (at / total) * ROLL_WIDTH;
        const raw = (beats / total) * ROLL_WIDTH;
        const width = Math.min(
          Math.max(1.5, raw - Math.min(2, raw * 0.16)),
          Math.max(0.5, ROLL_WIDTH - x),
        );
        let y: number;
        let height: number;
        if (track.wave === "noise") {
          const long = beats >= 0.25;
          height = hasPitch ? (long ? 4.5 : 2.5) : long ? 12 : 6;
          y = ROLL_HEIGHT - drumHeight + (drumHeight - height) / 2;
        } else {
          const ratio = clamp01((midiOf(frequency) - low) / span);
          height = index === 0 ? 3.2 : 2.4;
          y = pitchTop + (1 - ratio) * Math.max(pitchHeight - height, 0);
        }
        const key = Math.round(x / 2) * 64 + Math.round(y);
        if (!seen.has(key)) {
          seen.add(key);
          rects.push({ x, y, width, height });
        }
      }
      at += beats;
    }
    return { wave: track.wave, rects };
  });

  return {
    tracks,
    bars,
    drumLine: hasNoise && hasPitch ? ROLL_HEIGHT - drumHeight : undefined,
  };
};

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
