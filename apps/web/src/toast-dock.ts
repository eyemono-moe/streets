import {
  type ToastDock,
  type ToastObstacle,
  toastDock,
} from "@streets/core/view/toast-dock";
import { type Accessor, createMemo, createSignal, onCleanup } from "solid-js";
import { useAppWindow } from "./app-window";
import { createKeyboardViewport } from "./visible-viewport";

type Entry = {
  el: HTMLElement;
  win: Window;
  side: ToastObstacle["side"];
  visible: boolean;
};

const entries = new Set<Entry>();
const [version, setVersion] = createSignal(0);
const remeasure = () => setVersion((n) => n + 1);

/**
 * 1 列の画面で、下に出るトーストに避けさせる部品の ref。
 *
 * 作られているかではなく、見えているかで決める。横に並んだ隠れたカラムも描いたままなので、
 * 作られているだけの入力欄まで避けると、ほかのカラムを見ている間もトーストが浮く。
 */
export const useToastObstacle = (side: ToastObstacle["side"]) => {
  const win = useAppWindow() as Window & typeof globalThis;
  return (el: HTMLElement): void => {
    const entry: Entry = { el, win, side, visible: false };
    entries.add(entry);
    const seen = new win.IntersectionObserver(
      (records) => {
        // 画面の外でも、端が接していれば isIntersecting は true になる。
        entry.visible = (records.at(-1)?.intersectionRatio ?? 0) >= 0.5;
        remeasure();
      },
      { threshold: 0.5 },
    );
    const sized = new win.ResizeObserver(remeasure);
    seen.observe(el);
    sized.observe(el);
    onCleanup(() => {
      seen.disconnect();
      sized.disconnect();
      entries.delete(entry);
      remeasure();
    });
  };
};

/** いま描いている窓での、1 列の画面のトーストの置き場所。 */
export const createToastDock = (): Accessor<ToastDock> => {
  const win = useAppWindow();
  const keyboard = createKeyboardViewport(win);
  win.addEventListener("resize", remeasure);
  onCleanup(() => win.removeEventListener("resize", remeasure));
  return createMemo(
    () => {
      version();
      const root = win.document.documentElement;
      const shown = keyboard();
      return toastDock(
        [...entries]
          .filter((entry) => entry.win === win && entry.visible)
          .map(({ el, side }) => ({ side, rect: el.getBoundingClientRect() })),
        {
          width: root.clientWidth,
          height: root.clientHeight,
          visibleBottom: shown ? shown.top + shown.height : root.clientHeight,
        },
      );
    },
    undefined,
    { equals: (a, b) => a.bottom === b.bottom && a.right === b.right },
  );
};
