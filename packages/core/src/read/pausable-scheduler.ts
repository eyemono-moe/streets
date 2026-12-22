import { type Scheduler, defaultScheduler } from "./scheduler";

export type PausableScheduler = Scheduler & {
  /** 走っているタイマーを止め、残りの時間を覚える。 */
  pause(): void;
  /** 止めたタイマーを、残りの時間から走らせ直す。 */
  resume(): void;
};

type Timer = {
  callback: () => void;
  remaining: number;
  startedAt: number;
  handle?: ReturnType<typeof setTimeout>;
};

/**
 * 止めている間は進まないタイマー。iOS は裏にいる間タイマーを止め、戻った瞬間に
 * 期限の過ぎたものをまとめて発火させるので、裏にいた時間まで待ったことになる。
 * `now()` は止めない。イベントの `created_at` など、実際の時刻が要る所で使うため。
 */
export const createPausableScheduler = (
  base: Scheduler = defaultScheduler,
): PausableScheduler => {
  const timers = new Map<number, Timer>();
  let nextId = 1;
  let paused = false;

  const start = (id: number, timer: Timer) => {
    timer.startedAt = base.now();
    timer.handle = base.setTimeout(() => {
      timers.delete(id);
      timer.callback();
    }, timer.remaining);
  };

  return {
    now: () => base.now(),
    setTimeout(callback, delayMs) {
      const id = nextId++;
      const timer: Timer = { callback, remaining: delayMs, startedAt: 0 };
      timers.set(id, timer);
      if (!paused) start(id, timer);
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout(handle) {
      const id = handle as unknown as number;
      const timer = timers.get(id);
      if (!timer) return;
      timers.delete(id);
      if (timer.handle !== undefined) base.clearTimeout(timer.handle);
    },
    pause() {
      if (paused) return;
      paused = true;
      const at = base.now();
      for (const timer of timers.values()) {
        if (timer.handle === undefined) continue;
        base.clearTimeout(timer.handle);
        timer.handle = undefined;
        timer.remaining = Math.max(0, timer.remaining - (at - timer.startedAt));
      }
    },
    resume() {
      if (!paused) return;
      paused = false;
      for (const [id, timer] of timers) start(id, timer);
    },
  };
};
