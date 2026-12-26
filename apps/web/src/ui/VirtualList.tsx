import {
  type Virtualizer,
  createVirtualizer,
  defaultRangeExtractor,
  elementScroll,
  observeElementOffset,
} from "@tanstack/solid-virtual";
import {
  type Accessor,
  For,
  type JSX,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  untrack,
  useContext,
} from "solid-js";
import { holdsScroll } from "./scroll-hold";

/** 新しく溜まったものの種類。札や読み込みの知らせの文言を、種類ごとに書き分ける。 */
export type NewerNoun = "post" | "reaction" | "notification" | "message";

const ScrollContainerContext =
  createContext<Accessor<HTMLElement | undefined>>();

/**
 * 一覧を包むスクロール領域を、一覧が描かれる前から教える。一覧は作られる途中で
 * 今の位置を読むが、その時点では自分の要素がまだ無く、領域を辿れない。
 */
export const ScrollContainerProvider = ScrollContainerContext.Provider;

/** 先頭へ戻らなかったために、見ている位置より上に足されたもの。 */
export type NewerItem = { key: string; author?: string };

/**
 * 一覧が、上に溜まったものを知らせる先。一覧がいくつあっても（タブなど）、
 * 知らせる側がまとめて 1 つの札にする。
 */
export type NewerItemsReport = (
  owner: symbol,
  newer: NewerItemsReportValue | undefined,
) => void;

export type NewerItemsReportValue = {
  noun: NewerNoun;
  items: readonly NewerItem[];
  /** 先頭へ戻る前に呼ぶ。新しい側を捨てていて、先頭がいちばん新しいところでないときだけある。 */
  latest?: () => void;
};

const NewerItemsContext = createContext<NewerItemsReport>();

export const NewerItemsProvider = NewerItemsContext.Provider;

/** スクロール領域ごとの、その中の一覧を先頭へ送る操作。 */
const startScrollers = new WeakMap<
  HTMLElement,
  Set<(behavior: ScrollBehavior) => void>
>();

/**
 * スクロール領域を一番上へ送る。一覧があれば TanStack の命令として送る —— 領域の
 * `scrollTo` を直に呼ぶと、途中で行の高さが見積もりと違うたびに TanStack が位置を
 * 書き直し、ブラウザの滑らかなスクロールがそこで打ち切られる。
 */
export const scrollToStart = (scroller: HTMLElement) => {
  const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
  const lists = startScrollers.get(scroller);
  if (!lists || lists.size === 0) {
    scroller.scrollTo({ top: 0, behavior });
    return;
  }
  for (const toStart of lists) toStart(behavior);
};

export type VirtualListProps<T> = {
  items: readonly T[];
  itemKey: (item: T) => string;
  children: (item: T) => JSX.Element;
  /** 実測前に使う行高。大きく外れても、表示後は ResizeObserver で補正される。 */
  estimateSize?: number;
  /**
   * スクロール領域が `flex-direction: column-reverse`（チャットのように、下を基準に
   * 新しいものが下へ足され、古いものを上へ取り足す）。位置を保つのはブラウザに
   * 任せ、TanStack にはふつうの向きの位置に直して渡す。
   */
  reversed?: boolean;
  /**
   * 一番上にいるときに先頭へ足されたら、足されたものへ上がる。既定は上がる。過去から
   * 新しい方へ読み進める一覧では、足された束の一番上へ飛ばずに、読んでいる行に留まる。
   */
  followsStart?: boolean;
  /**
   * 先頭へ戻らなかったときに上へ足されたものを、`NewerItemsProvider` へ知らせる。
   * `noun` は札で数えるときの呼び名（「投稿」など）、`authorOf` は札に並べる人。
   */
  newer?: {
    noun: NewerNoun;
    authorOf: (item: T) => string | undefined;
    /** 一覧にまだ入れていないが、上に届いているもの。新しい順。 */
    pending?: readonly NewerItem[];
    /**
     * 捨てた新しい側を順に取り直さずに、いちばん新しいところから読み直す。新しい側を
     * 捨てているときだけ渡す。
     */
    latest?: () => void;
  };
  /** いちばん上にいるかが変わったら知らせる。 */
  onAtStart?: (atStart: boolean) => void;
  class?: string;
};

/**
 * `column-reverse` の領域の位置を、先頭からの距離に直す。`scrollTop` は一番下が 0 で、
 * 上へ行くほど負になる。
 */
const reversedOffset = (element: HTMLElement): number =>
  element.scrollHeight - element.clientHeight + element.scrollTop;

/**
 * `column-reverse` の領域の位置を TanStack へ渡す。上へ足したときは `scrollTop` が
 * 変わらずスクロールも起きないまま先頭からの距離だけが変わるので、中身の大きさが
 * 変わったときにも渡し直す。
 */
const observeReversedOffset = (
  instance: Virtualizer<HTMLElement, HTMLDivElement>,
  callback: (offset: number, isScrolling: boolean) => void,
) => {
  const element = instance.scrollElement;
  if (!element) return;
  const report = () => callback(reversedOffset(element), false);
  const resize = new ResizeObserver(report);
  for (const child of element.children) resize.observe(child);
  report();
  const stop = observeElementOffset(instance, (_, isScrolling) =>
    callback(reversedOffset(element), isScrolling),
  );
  return () => {
    resize.disconnect();
    stop?.();
  };
};

/**
 * 親のスクロール領域に対して、見えている行とその前後だけを DOM に置く。
 * 行高は固定せず `measureElement` で測るため、長文や画像を含む投稿にも使える。
 */
const VirtualList = <T,>(props: VirtualListProps<T>): JSX.Element => {
  let root: HTMLDivElement | undefined;
  let followsStart = true;
  let firstKey: string | undefined;
  let focusedKey: string | undefined;
  const container = useContext(ScrollContainerContext);
  const reportNewer = useContext(NewerItemsContext);
  /** 見ている位置より上に足され、まだ見えていないものの key。新しい順。 */
  const [unseen, setUnseen] = createSignal<readonly string[]>([]);
  /**
   * 置かれるまで行を 0 件と見せる。置かれる前は一覧の位置（scrollMargin）を
   * 測れず 0 になり、その値で並べた行の高さの補正が、スクロール位置を
   * 実際とずれた向きへ動かす。
   */
  const [mounted, setMounted] = createSignal(false);
  /**
   * 一覧より上にあるもの（プロフィールなど）の高さ。TanStack は options を
   * 渡された時点の値で写し取るので、DOM を読む getter では古い値が残る。測って
   * signal に入れ、変わったら options を渡し直させる。
   */
  const [margin, setMargin] = createSignal(0);
  const measureMargin = () => {
    const scroller = scrollElement();
    if (!root || !scroller) return;
    setMargin(
      root.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        (props.reversed ? reversedOffset(scroller) : scroller.scrollTop),
    );
  };
  const scrollElement = () =>
    (root?.closest("[data-scroll-container]") as HTMLElement | null) ??
    container?.() ??
    root?.parentElement ??
    null;
  const virtualizer = createVirtualizer<HTMLElement, HTMLDivElement>({
    get count() {
      return mounted() ? props.items.length : 0;
    },
    getScrollElement: scrollElement,
    estimateSize: () => props.estimateSize ?? 180,
    getItemKey: (index) => {
      const item = props.items[index];
      return item === undefined ? index : props.itemKey(item);
    },
    get scrollMargin() {
      return margin();
    },
    // 付けた時点の位置から始める。既定の 0 だと、付けたとたんにスクロール領域を
    // 先頭へ動かす —— 領域は一覧より上のもの（プロフィールなど）と共有なので、
    // タブを切り替えるたびにカラムの先頭まで戻ってしまう。
    initialOffset: () => {
      const scroller = scrollElement();
      if (!scroller) return 0;
      return props.reversed ? reversedOffset(scroller) : scroller.scrollTop;
    },
    ...(props.reversed
      ? {
          observeElementOffset: observeReversedOffset,
          scrollToFn: (offset, options, instance) => {
            const scroller = instance.scrollElement;
            if (!scroller) return;
            elementScroll(
              offset - (scroller.scrollHeight - scroller.clientHeight),
              options,
              instance,
            );
          },
        }
      : {}),
    // 先頭への追加で既存の投稿が後ろへずれても、表示中の投稿を同じ位置に保つ。
    // column-reverse の領域では、下を基準にするブラウザが保つ。
    anchorTo: props.reversed ? "start" : "end",
    // 末尾に張り付く扱いを切る。`anchorTo: "end"` は末尾まで見えている一覧を
    // 「末尾にいる」とみなし、行の高さが見積もりから縮むたびに末尾を保つよう
    // スクロール位置を戻す。短い一覧の上にプロフィールがあると、そこまで引き戻される。
    // 末尾は一番古い投稿なので、張り付く理由が無い。
    scrollEndThreshold: -1,
    overscan: 5,
    // フォーカスのある行は、画面から離れても捨てない。捨てるとフォーカスが body へ
    // 落ち、次の Tab が先頭から始まる。
    rangeExtractor: (range) => {
      const indexes = defaultRangeExtractor(range);
      if (focusedKey === undefined) return indexes;
      const focused = props.items.findIndex(
        (item) => props.itemKey(item) === focusedKey,
      );
      if (focused < 0 || indexes.includes(focused)) return indexes;
      return [...indexes, focused].sort((a, b) => a - b);
    },
  });
  if (props.reversed) {
    // 行の高さが変わったときの位置の補正もブラウザに任せる。TanStack も補正すると二重になる。
    virtualizer.shouldAdjustScrollPositionOnItemSizeChange = () => false;
  }

  onMount(() => {
    measureMargin();
    setMounted(true);
    const scroller = scrollElement();
    if (!scroller) return;
    if (!props.reversed) {
      const lists = startScrollers.get(scroller) ?? new Set();
      startScrollers.set(scroller, lists);
      const toStart = (behavior: ScrollBehavior) =>
        virtualizer.scrollToOffset(0, { behavior });
      lists.add(toStart);
      onCleanup(() => lists.delete(toStart));
    }
    // 上にあるものの高さが変わる（画像が読み込まれるなど）と、一覧の位置も変わる。
    const resize = new ResizeObserver(measureMargin);
    for (const child of scroller.children) resize.observe(child);
    onCleanup(() => resize.disconnect());
    let frame: number | undefined;
    let atStart: boolean | undefined;
    const onScroll = () => {
      followsStart = scroller.scrollTop <= 1;
      if (followsStart !== atStart) {
        atStart = followsStart;
        props.onAtStart?.(atStart);
      }
      if (frame !== undefined || untrack(unseen).length === 0) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        dropSeen(scroller);
      });
    };
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    onCleanup(() => {
      scroller.removeEventListener("scroll", onScroll);
      if (frame !== undefined) cancelAnimationFrame(frame);
    });
  });

  /** 上端が見えるところまで戻ってきたものを、まだ見ていないものから外す。 */
  const dropSeen = (scroller: HTMLElement) => {
    if (scroller.scrollTop <= 1) {
      setUnseen([]);
      return;
    }
    const indexes = new Map(
      props.items.map((item, index) => [props.itemKey(item), index]),
    );
    setUnseen((keys) =>
      keys.filter((key) => {
        const index = indexes.get(key);
        if (index === undefined) return false;
        const start = virtualizer.measurementsCache[index]?.start;
        return start !== undefined && start < scroller.scrollTop;
      }),
    );
  };

  createEffect(() => {
    if (props.reversed || props.followsStart === false) return;
    const items = props.items;
    const first = items[0];
    const nextKey = first === undefined ? undefined : props.itemKey(first);
    const previousKey = firstKey;
    firstKey = nextKey;
    if (previousKey === undefined || nextKey === previousKey) return;
    const scroller = scrollElement();
    if (followsStart && scroller && !holdsScroll(scroller)) {
      // anchorTo は既存行を安定させるため常に有効にし、一覧先頭にいた場合だけ
      // その補正後にカラム全体の先頭へ追従する。virtualizer の offset 0 は
      // scrollMargin の後ろなので、一覧より上に内容があるとそこまで隠してしまう。
      queueMicrotask(() => scroller.scrollTo({ top: 0 }));
      return;
    }
    // 戻らなければ anchorTo が見ている行を保つので、足されたものは見ている位置より上に入る。
    const until = items.findIndex(
      (item) => props.itemKey(item) === previousKey,
    );
    if (until <= 0) return;
    const added = items.slice(0, until).map((item) => props.itemKey(item));
    const fresh = new Set(added);
    setUnseen((keys) => [...added, ...keys.filter((key) => !fresh.has(key))]);
  });

  if (reportNewer) {
    const owner = Symbol();
    createEffect(() => {
      const newer = props.newer;
      if (!newer) return;
      const keys = unseen();
      const pending = newer.pending ?? [];
      const latest = newer.latest;
      // 何も溜まっていない間は、届くたびに一覧全体を引き直さない。
      if (keys.length === 0) {
        reportNewer(owner, { noun: newer.noun, items: pending, latest });
        return;
      }
      const byKey = new Map(
        props.items.map((item) => [props.itemKey(item), item]),
      );
      const items = keys.flatMap((key) => {
        const item = byKey.get(key);
        return item === undefined
          ? []
          : [{ key, author: newer.authorOf(item) }];
      });
      reportNewer(owner, {
        noun: newer.noun,
        items: [...pending, ...items],
        latest,
      });
    });
    onCleanup(() => reportNewer(owner, undefined));
  }

  /**
   * 表示する中身と、その置き場所。TanStack は「何番目か」で行を返すが、行を
   * 番号で作り直すと、先頭に 1 件入っただけで全部の行が作り直される —— 開いて
   * いたメニューやダイアログが消えてしまう。中身ごとに行を持ち、位置だけを
   * 動かす。
   */
  const placements = createMemo(() => {
    const map = new Map<string, { index: number; start: number }>();
    for (const row of virtualizer.getVirtualItems()) {
      const item = props.items[row.index];
      if (item === undefined) continue;
      map.set(props.itemKey(item), { index: row.index, start: row.start });
    }
    return map;
  });
  const visible = createMemo(() => {
    const items: T[] = [];
    for (const row of virtualizer.getVirtualItems()) {
      const item = props.items[row.index];
      if (item !== undefined) items.push(item);
    }
    return items;
  });

  return (
    <div
      ref={root}
      class={`relative w-full ${props.class ?? ""}`}
      onFocusIn={(event) => {
        const row = [...(root?.children ?? [])].find(
          (child): child is HTMLElement =>
            child instanceof HTMLElement &&
            child.contains(event.target as Node),
        );
        focusedKey = row?.dataset.key;
      }}
      onFocusOut={(event) => {
        if (!root?.contains(event.relatedTarget as Node | null)) {
          focusedKey = undefined;
        }
      }}
      style={{ height: `${virtualizer.getTotalSize()}px` }}
    >
      <For each={visible()}>
        {(item) => {
          const placement = () => placements().get(props.itemKey(item));
          let element: HTMLDivElement | undefined;
          // 番号が変わったら測り直させる。TanStack は data-index で行を見分ける。
          // ここで測ると、先頭への追従（下の scrollTo）より先に高さが確定する。
          createEffect(() => {
            if (placement()?.index === undefined) return;
            if (element?.isConnected) virtualizer.measureElement(element);
          });
          return (
            <div
              ref={element}
              data-virtual-row
              data-index={placement()?.index}
              data-key={props.itemKey(item)}
              // 行も Tab の順番に入れる。ボタンから Shift+Tab で行へ戻れ、最後のボタンの
              // 次が次の行になる。順番に入るのは DOM に置いた前後の行だけで、全件ではない。
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 行は一覧の中の 1 件として、キーで止まる先にする
              tabIndex={0}
              class="absolute top-0 left-0 w-full outline-none focus-visible:outline-2 focus-visible:outline-accent-5 focus-visible:outline-solid focus-visible:-outline-offset-2"
              style={{
                transform: `translateY(${(placement()?.start ?? 0) - virtualizer.options.scrollMargin}px)`,
              }}
            >
              {props.children(item)}
            </div>
          );
        }}
      </For>
    </div>
  );
};

export default VirtualList;
