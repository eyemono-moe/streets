import type { SfxPack, SfxSong, SfxSound } from "@streets/core/nostr/sfx";
import {
  type SfxNote,
  songNotes,
  soundNotes,
  soundSeconds,
} from "@streets/core/view/sfx-score";
import { createSignal } from "solid-js";

/**
 * 曲は一度に 1 曲だけ鳴らす。別の曲を鳴らすと前の曲を止める。
 * 音は Web Audio のオシレーターでその場で作る（音声ファイルは運ばれてこない）。
 */

/** 長い曲を一度に全部予約すると、数千のノードを先に作ることになる。少し先まで予約し続ける。 */
const SCHEDULE_AHEAD = 1.5;
const SCHEDULE_INTERVAL_MS = 250;
/** 試聴の印を出しておく最短の時間。短い音だと押したことが見えない。 */
const MIN_AUDITION_MS = 180;

let context: AudioContext | undefined;
let noise: AudioBuffer | undefined;

/**
 * 押されたときに作る。ブラウザは利用者の操作の前に音を出させないので、
 * 読み込んだ時点で作っても止まったままになる。
 */
const audio = (): AudioContext => {
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
  return context;
};

const noiseBuffer = (ctx: AudioContext): AudioBuffer => {
  if (noise) return noise;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noise = buffer;
  return buffer;
};

/** 鳴らし始めに最大の音量を置き、終わりへ向けて消す。nokakoi の音と同じ減衰にする。 */
const scheduleNote = (
  ctx: AudioContext,
  note: SfxNote,
  when: number,
  seconds: number,
  nodes: Set<AudioScheduledSourceNode>,
) => {
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  let source: AudioScheduledSourceNode;
  let stopAt = when + seconds;
  if (note.wave === "noise") {
    // 短すぎる打撃は、立ち上がる前に消えて聞こえない。
    const length = Math.max(seconds, 0.03);
    const buffer = ctx.createBufferSource();
    buffer.buffer = noiseBuffer(ctx);
    buffer.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 4000;
    buffer.connect(filter);
    filter.connect(gain);
    gain.gain.setValueAtTime(note.volume, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
    buffer.start(when, Math.random() * 1.5);
    source = buffer;
    stopAt = when + length + 0.02;
  } else {
    const oscillator = ctx.createOscillator();
    oscillator.type = note.wave;
    oscillator.frequency.setValueAtTime(note.frequency, when);
    oscillator.connect(gain);
    gain.gain.setValueAtTime(note.volume, when);
    gain.gain.linearRampToValueAtTime(0.0001, when + seconds);
    oscillator.start(when);
    source = oscillator;
  }
  nodes.add(source);
  source.onended = () => {
    nodes.delete(source);
    source.disconnect();
    gain.disconnect();
  };
  source.stop(stopAt);
};

type Playback = {
  key: string;
  ctx: AudioContext;
  song: SfxSong;
  notes: SfxNote[];
  /** いまの周回が始まった時刻（AudioContext の時計）。 */
  cycleStart: number;
  startedAt: number;
  index: number;
  nodes: Set<AudioScheduledSourceNode>;
  timer?: ReturnType<typeof setTimeout>;
};

let current: Playback | undefined;
const [playingKey, setPlayingKey] = createSignal<string | undefined>();

/** 鳴っている曲のキー。カードはこれで「停止」を出す。 */
export const playingSong = playingKey;

const schedule = (playback: Playback) => {
  if (current !== playback) return;
  const { ctx, song } = playback;
  const now = ctx.currentTime;
  const horizon = now + SCHEDULE_AHEAD;
  for (;;) {
    if (playback.index >= playback.notes.length) {
      const next = playback.cycleStart + song.seconds;
      if (!song.loop || next > horizon) break;
      playback.cycleStart = next;
      playback.index = 0;
      continue;
    }
    const note = playback.notes[playback.index];
    if (!note) break;
    const when = playback.cycleStart + note.start;
    if (when > horizon) break;
    playback.index += 1;
    // 予約が遅れた音は、遅れた分を削って鳴らす。後ろの音とずれないように。
    const startAt = Math.max(when, now + 0.01);
    const remaining = note.seconds - (startAt - when);
    if (remaining > 0) {
      scheduleNote(ctx, note, startAt, remaining, playback.nodes);
    }
  }
  if (!song.loop && now >= playback.cycleStart + song.seconds + 0.05) {
    stopSong();
    return;
  }
  playback.timer = setTimeout(() => schedule(playback), SCHEDULE_INTERVAL_MS);
};

export const playSong = (key: string, song: SfxSong) => {
  stopSong();
  const ctx = audio();
  const start = ctx.currentTime + 0.05;
  const playback: Playback = {
    key,
    ctx,
    song,
    notes: songNotes(song),
    cycleStart: start,
    startedAt: start,
    index: 0,
    nodes: new Set(),
  };
  current = playback;
  setPlayingKey(key);
  schedule(playback);
};

export const stopSong = () => {
  const playback = current;
  if (!playback) return;
  current = undefined;
  clearTimeout(playback.timer);
  for (const node of playback.nodes) {
    node.onended = null;
    node.stop();
    node.disconnect();
  }
  playback.nodes.clear();
  setPlayingKey(undefined);
};

/** 鳴っている曲の、いまの周回の頭からの秒数。 */
export const songElapsed = (key: string): number | undefined => {
  const playback = current;
  if (!playback || playback.key !== key) return undefined;
  const elapsed = Math.max(playback.ctx.currentTime - playback.startedAt, 0);
  return playback.song.loop
    ? elapsed % playback.song.seconds
    : Math.min(elapsed, playback.song.seconds);
};

const presence = new Map<string, number>();

/**
 * カードが画面にある間だけ曲を鳴らす。カードが消えたあとも鳴り続けると、止める
 * ボタンがどこにも無くなる。同じ曲のカードが別のカラムに残っていれば止めない。
 */
export const retainSong = (key: string): (() => void) => {
  presence.set(key, (presence.get(key) ?? 0) + 1);
  return () => {
    const left = (presence.get(key) ?? 1) - 1;
    if (left > 0) {
      presence.set(key, left);
      return;
    }
    presence.delete(key);
    if (current?.key === key) stopSong();
  };
};

const [auditioning, setAuditioning] = createSignal<string | undefined>();

/** 試聴している音のキー（`<パックのキー>:<音の名前>`）。 */
export const auditioningSound = auditioning;

export const soundKey = (packKey: string, sound: SfxSound) =>
  `${packKey}:${sound.name}`;

let auditionTimer: ReturnType<typeof setTimeout> | undefined;

/** パックの音を 1 つ鳴らす。曲とは重ねて鳴らしてよい（短い効果音なので）。 */
export const auditionSound = (
  packKey: string,
  pack: SfxPack,
  sound: SfxSound,
) => {
  const ctx = audio();
  const start = ctx.currentTime + 0.01;
  const nodes = new Set<AudioScheduledSourceNode>();
  for (const note of soundNotes(pack, sound)) {
    scheduleNote(ctx, note, start + note.start, note.seconds, nodes);
  }
  const key = soundKey(packKey, sound);
  setAuditioning(key);
  clearTimeout(auditionTimer);
  auditionTimer = setTimeout(
    () => setAuditioning((now) => (now === key ? undefined : now)),
    Math.max(soundSeconds(sound) * 1000, MIN_AUDITION_MS),
  );
};
