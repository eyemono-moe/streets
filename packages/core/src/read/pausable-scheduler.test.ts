import { describe, expect, it, vi } from "vite-plus/test";
import { createFakeClock } from "./fake-clock";
import { createPausableScheduler } from "./pausable-scheduler";

describe("createPausableScheduler", () => {
  it("止めている間に過ぎた時間を数えない", () => {
    const clock = createFakeClock();
    const scheduler = createPausableScheduler(clock);
    const fired = vi.fn();
    scheduler.setTimeout(fired, 10_000);

    clock.advance(4_000);
    scheduler.pause();
    clock.advance(300_000);
    expect(fired).not.toHaveBeenCalled();

    scheduler.resume();
    clock.advance(5_999);
    expect(fired).not.toHaveBeenCalled();
    clock.advance(1);
    expect(fired).toHaveBeenCalledOnce();
  });

  it("止めている間に置いたタイマーは、戻してから数え始める", () => {
    const clock = createFakeClock();
    const scheduler = createPausableScheduler(clock);
    const fired = vi.fn();
    scheduler.pause();
    scheduler.setTimeout(fired, 1_000);
    clock.advance(5_000);
    expect(fired).not.toHaveBeenCalled();

    scheduler.resume();
    clock.advance(1_000);
    expect(fired).toHaveBeenCalledOnce();
  });

  it("止めている間に消したタイマーは、戻しても発火しない", () => {
    const clock = createFakeClock();
    const scheduler = createPausableScheduler(clock);
    const fired = vi.fn();
    const handle = scheduler.setTimeout(fired, 1_000);
    scheduler.pause();
    scheduler.clearTimeout(handle);
    scheduler.resume();
    clock.advance(10_000);
    expect(fired).not.toHaveBeenCalled();
    expect(clock.pendingCount).toBe(0);
  });

  it("今の時刻は止めない", () => {
    const clock = createFakeClock();
    const scheduler = createPausableScheduler(clock);
    scheduler.pause();
    clock.advance(60_000);
    expect(scheduler.now()).toBe(60_000);
  });
});
