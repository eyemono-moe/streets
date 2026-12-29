import { embedHeightOf } from "@streets/core/embed/embed-message";

/*
 * 貼った先のページで動く `/embed.js`。引用文（`blockquote.streets-embed`）を、投稿の
 * カードを出す iframe に置き換える。ほかの人のサイトで動くので、依存を持たず、触るのは
 * 自分の引用文と `window.streetsEmbed` だけにする。
 */

type StreetsEmbed = {
  /** 後から足した引用文を置き換える。記事を画面の中で差し替えるサイトが呼ぶ。 */
  scan: (root?: ParentNode) => void;
};

declare global {
  interface Window {
    streetsEmbed?: StreetsEmbed;
  }
}

const ENTITY = /^(?:note|nevent|naddr)1[02-9ac-hj-np-z]+$/;

const start = (origin: string): StreetsEmbed => {
  type Card = { frame: HTMLIFrameElement; quote: HTMLElement };
  const cards = new Set<Card>();

  const mount = (quote: HTMLElement) => {
    const entity = quote.dataset.streetsEntity ?? "";
    const parent = quote.parentNode;
    if (!parent || !ENTITY.test(entity)) return;

    const box = document.createElement("div");
    box.style.cssText = "position:relative;max-width:550px;margin:10px 0";
    const frame = document.createElement("iframe");
    frame.src = `${origin}/embed/${entity}`;
    frame.loading = "lazy";
    frame.title = "Streets";
    frame.allow = "fullscreen";
    // カードを描けるまで引用文に重ねて隠しておく。display:none や高さ 0 にすると、
    // 画面に近づいても読み込まれない。color-scheme は埋め込みのページと揃える ——
    // 違うと、枠の中が不透明に塗られて角の外に出る。light だけにすると、Firefox と
    // Safari では枠の中の prefers-color-scheme まで light になり、カードが暗くならない。
    frame.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;border:0;display:block;visibility:hidden;color-scheme:light dark";
    parent.insertBefore(box, quote);
    box.append(quote, frame);
    cards.add({ frame, quote });
  };

  window.addEventListener("message", (event) => {
    if (event.origin !== origin) return;
    const height = embedHeightOf(event.data);
    if (height === undefined) return;
    for (const { frame, quote } of cards) {
      if (frame.contentWindow !== event.source) continue;
      quote.remove();
      frame.style.position = "static";
      frame.style.visibility = "visible";
      frame.style.height = `${height}px`;
    }
  });

  return {
    scan: (root = document) => {
      for (const quote of root.querySelectorAll<HTMLElement>(
        "blockquote.streets-embed[data-streets-entity]:not([data-streets-ready])",
      )) {
        quote.dataset.streetsReady = "";
        mount(quote);
      }
    },
  };
};

const run = () => {
  // `async` のスクリプトでも、動いている間は自分の要素が取れる。
  const script = document.currentScript;
  if (!window.streetsEmbed) {
    if (!(script instanceof HTMLScriptElement)) return;
    window.streetsEmbed = start(new URL(script.src).origin);
  }
  // 投稿ごとにスクリプトも貼られるので、2 つ目からは探すだけにする。
  const { scan } = window.streetsEmbed;
  scan();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => scan());
  }
};

run();
