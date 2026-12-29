import type { EmbedHeightMessage } from "@streets/core/embed/embed-message";
import { type Accessor, createEffect, onCleanup } from "solid-js";

/**
 * カードの高さを、貼った先のページへ知らせる。最初の知らせで引用文がカードに
 * 置き換わるので、`shown` になるまで（読み込み中・見つからない）は送らない ——
 * リレーから投稿が消えても、引用文は読めたままにする。
 */
export const reportHeight = (
  card: Accessor<HTMLElement | undefined>,
  shown: Accessor<boolean>,
) => {
  if (window.parent === window) return;
  createEffect(() => {
    const element = card();
    if (!element || !shown()) return;
    let sent = 0;
    const send = () => {
      const { height } = element.getBoundingClientRect();
      if (height === sent) return;
      sent = height;
      const message: EmbedHeightMessage = {
        type: "streets-embed:height",
        height,
      };
      // 貼った先のオリジンは分からない。高さは見られて困るものではない。
      window.parent.postMessage(message, "*");
    };
    // 画面の外にある別オリジンの枠では、ブラウザが ResizeObserver を止める。それだけに
    // 頼ると画面に入ってから高さが変わり、読んでいる本文がずれる。
    const timer = setTimeout(send);
    const observer = new ResizeObserver(send);
    observer.observe(element);
    onCleanup(() => {
      clearTimeout(timer);
      observer.disconnect();
    });
  });
};
