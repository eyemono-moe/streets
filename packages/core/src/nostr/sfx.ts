/**
 * nokakoi の効果音パック（sfx-pack）と曲（sfx-song）。どちらも kind:30078
 * （NIP-78 のアプリのデータ）に載り、`d` の接頭辞で見分ける。
 *
 * 仕様は NIP ではなく nokakoi の仕様案（パック Draft 0.3・曲 Draft 0.2）:
 * https://nokakoi.com/docs/sfx/ ・ https://nokakoi.com/docs/sfx/song/
 *
 * > A pack is published as kind:30078 (a parameterized replaceable event) with
 * > d = "sfx-pack/<name>". The content is a single JSON
 * > A song is published as kind:30078 with d = "sfx-song/<name>".
 *
 * content の形（曲）:
 *   { "version": 1, "title": "…", "bpm": 160, "loop": true,
 *     "tracks": [{ "wave": "square", "volume": 0.22, "steps": [[880, 0.5], [0, 0.5]] }] }
 * content の形（パック）:
 *   { "version": 1, "title": "…", "wave": "square", "volume": 0.06,
 *     "sounds": { "publish": [[523.25, 0.045], [659.25, 0.045]] } }
 *
 * 読む側の上限はカードの実装ガイド（https://nokakoi.com/docs/sfx/cards/）の例に従う。
 * > Example reader limits: 4 tracks, 8192 steps/track, 4800 beats, BPM 40–300,
 * > 20–8000 Hz, volume 0.01–0.3 / 32 sound names, 32 notes/sound, 4 seconds total
 */
import { NIP78_KIND } from "../solid/create-nip78-document";
import type { NostrEvent } from "./event";

export type SfxWave = "square" | "triangle" | "sine" | "sawtooth";
export type SfxSongWave = SfxWave | "noise";

/** `[周波数, 長さ]`。周波数 0 は休み。noise のトラックでは 1 が打つ・0 が休み。 */
export type SfxStep = readonly [frequency: number, length: number];

export type SfxTrack = {
  wave: SfxSongWave;
  volume: number;
  /** 長さは拍。 */
  steps: readonly SfxStep[];
};

export type SfxSong = {
  bpm: number;
  loop: boolean;
  tracks: readonly SfxTrack[];
  /** いちばん長いトラックの拍数。 */
  beats: number;
  seconds: number;
};

export type SfxSound = {
  name: string;
  /** 長さは秒。 */
  steps: readonly SfxStep[];
};

export type SfxPack = {
  wave: SfxWave;
  volume: number;
  /** 標準の名前を先に、それ以外を名前順に並べる。 */
  sounds: readonly SfxSound[];
};

type SfxBody<T> =
  | { status: "ready"; value: T }
  /** 中身を空にした版で上書きされた。 */
  | { status: "withdrawn" }
  /** JSON として読めない、または鳴らせる音が 1 つも無い。 */
  | { status: "invalid" };

type SfxHead = {
  /** `d` の接頭辞を除いた名前。 */
  name: string;
  /** `title` が無ければ `name`。 */
  title: string;
};

export type SfxCard =
  | (SfxHead & { type: "song" } & SfxBody<SfxSong>)
  | (SfxHead & { type: "pack" } & SfxBody<SfxPack>);

const SONG_PREFIX = "sfx-song/";
const PACK_PREFIX = "sfx-pack/";

const PACK_WAVES: readonly SfxWave[] = [
  "square",
  "triangle",
  "sine",
  "sawtooth",
];
const SONG_WAVES: readonly SfxSongWave[] = [...PACK_WAVES, "noise"];

/** パック仕様の標準の名前と、nokakoi の拡張の名前。カードではこの順に並べる。 */
export const KNOWN_SFX_SOUNDS = [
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
] as const;

export type KnownSfxSound = (typeof KNOWN_SFX_SOUNDS)[number];

export const isKnownSfxSound = (name: string): name is KnownSfxSound =>
  (KNOWN_SFX_SOUNDS as readonly string[]).includes(name);

const LIMITS = {
  tracks: 4,
  stepsPerTrack: 8192,
  beats: 4800,
  sounds: 32,
  notesPerSound: 32,
  soundSeconds: 4,
  minFrequency: 20,
  maxFrequency: 8000,
  minVolume: 0.01,
  maxVolume: 0.3,
  titleLength: 64,
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const NOTE_OFFSETS: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** `"A4"`・`"C#5"`・`"Bb3"` を周波数にする。A4 = 440Hz の平均律。 */
export const noteFrequency = (name: string): number | undefined => {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name.trim());
  if (!match) return undefined;
  const [, letter, accidental, octave] = match;
  const semitone =
    (NOTE_OFFSETS[letter] ?? 0) +
    (accidental === "#" ? 1 : accidental === "b" ? -1 : 0);
  const midi = (Number(octave) + 1) * 12 + semitone;
  if (midi < 0 || midi > 127) return undefined;
  return Math.round(440 * 2 ** ((midi - 69) / 12) * 100) / 100;
};

const frequencyOf = (value: unknown): number | undefined => {
  if (typeof value === "string") return noteFrequency(value);
  return finite(value) ? value : undefined;
};

const audible = (frequency: number) =>
  frequency === 0 ||
  (frequency >= LIMITS.minFrequency && frequency <= LIMITS.maxFrequency);

const volumeOf = (value: unknown, fallback: number) =>
  clamp(finite(value) ? value : fallback, LIMITS.minVolume, LIMITS.maxVolume);

/** 制御文字を除き、長さを切る。 */
const cleanTitle = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const title = Array.from(value)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code > 0x1f && code !== 0x7f;
    })
    .join("")
    .trim();
  return title
    ? Array.from(title).slice(0, LIMITS.titleLength).join("")
    : undefined;
};

const parseTrack = (input: unknown): SfxTrack | undefined => {
  if (!isRecord(input) || !Array.isArray(input.steps)) return undefined;
  const wave = SONG_WAVES.find((name) => name === input.wave) ?? "square";
  const steps: SfxStep[] = [];
  let beats = 0;
  for (const step of input.steps.slice(0, LIMITS.stepsPerTrack)) {
    if (!Array.isArray(step)) continue;
    const frequency = frequencyOf(step[0]);
    const length = step[1];
    if (frequency === undefined || !finite(length)) continue;
    if (wave !== "noise" && !audible(frequency)) continue;
    const clamped = clamp(length, 0.01, 32);
    beats += clamped;
    if (beats > LIMITS.beats) break;
    steps.push([
      wave === "noise" ? (frequency > 0 ? 1 : 0) : frequency,
      clamped,
    ]);
  }
  if (steps.length === 0) return undefined;
  return { wave, volume: volumeOf(input.volume, 0.15), steps };
};

const parseSong = (content: Record<string, unknown>): SfxBody<SfxSong> => {
  if (!Array.isArray(content.tracks)) return { status: "invalid" };
  if (content.tracks.length === 0) return { status: "withdrawn" };
  const tracks = content.tracks
    .slice(0, LIMITS.tracks)
    .map(parseTrack)
    .filter((track) => track !== undefined);
  if (tracks.length === 0) return { status: "invalid" };
  const bpm = clamp(finite(content.bpm) ? content.bpm : 120, 40, 300);
  const beats = Math.max(
    ...tracks.map((track) =>
      track.steps.reduce((sum, [, length]) => sum + length, 0),
    ),
  );
  return {
    status: "ready",
    value: {
      bpm,
      loop: content.loop === true,
      tracks,
      beats,
      seconds: (beats * 60) / bpm,
    },
  };
};

const parseSound = (name: string, input: unknown): SfxSound | undefined => {
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(name) || !Array.isArray(input)) {
    return undefined;
  }
  const steps: SfxStep[] = [];
  let seconds = 0;
  for (const step of input.slice(0, LIMITS.notesPerSound)) {
    if (!Array.isArray(step)) continue;
    const frequency = frequencyOf(step[0]);
    const length = step[1];
    if (frequency === undefined || !finite(length) || !audible(frequency)) {
      continue;
    }
    const clamped = clamp(length, 0.01, 1);
    seconds += clamped;
    if (seconds > LIMITS.soundSeconds) break;
    steps.push([frequency, clamped]);
  }
  return steps.length > 0 ? { name, steps } : undefined;
};

const soundOrder = (name: string) =>
  isKnownSfxSound(name)
    ? KNOWN_SFX_SOUNDS.indexOf(name)
    : KNOWN_SFX_SOUNDS.length;

const parsePack = (content: Record<string, unknown>): SfxBody<SfxPack> => {
  if (!isRecord(content.sounds)) return { status: "invalid" };
  const entries = Object.entries(content.sounds);
  if (entries.length === 0) return { status: "withdrawn" };
  const sounds = entries
    .slice(0, LIMITS.sounds)
    .map(([name, steps]) => parseSound(name, steps))
    .filter((sound) => sound !== undefined)
    .sort(
      (a, b) =>
        soundOrder(a.name) - soundOrder(b.name) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
  if (sounds.length === 0) return { status: "invalid" };
  return {
    status: "ready",
    value: {
      wave: PACK_WAVES.find((name) => name === content.wave) ?? "square",
      volume: volumeOf(content.volume, 0.06),
      sounds,
    },
  };
};

const parseContent = (content: string): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(content);
    if (!isRecord(value)) return undefined;
    // 先の版は形が変わりうるので、知らない版は鳴らさない。
    if (value.version !== undefined && value.version !== 1) return undefined;
    return value;
  } catch {
    return undefined;
  }
};

/**
 * 効果音パックか曲なら、カードに出す形で返す。どちらでもない kind:30078
 * （アプリの設定など）は `undefined`。
 */
export const parseSfxEvent = (event: NostrEvent): SfxCard | undefined => {
  if (event.kind !== NIP78_KIND) return undefined;
  const identifier = event.tags.find((tag) => tag[0] === "d")?.[1] ?? "";
  const type = identifier.startsWith(SONG_PREFIX)
    ? "song"
    : identifier.startsWith(PACK_PREFIX)
      ? "pack"
      : undefined;
  if (!type) return undefined;
  const prefix = type === "song" ? SONG_PREFIX : PACK_PREFIX;
  const name = identifier.slice(prefix.length).trim();
  if (!name) return undefined;
  const content = parseContent(event.content);
  const title = cleanTitle(content?.title) ?? name;
  if (type === "song") {
    return {
      type,
      name,
      title,
      ...(content ? parseSong(content) : { status: "invalid" }),
    };
  }
  return {
    type,
    name,
    title,
    ...(content ? parsePack(content) : { status: "invalid" }),
  };
};
