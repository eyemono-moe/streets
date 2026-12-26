import { Presence } from "@ark-ui/solid/presence";
import type { MessageVisibility } from "@streets/core/nostr/channel";
import type { NewerPaging } from "@streets/core/read/newer-page";
import type { Paging } from "@streets/core/read/source";
import type { ChatOrder } from "@streets/core/settings/chat-order-setting";
import type { ChatRow } from "@streets/core/view/chat";
import {
  type Component,
  type JSX,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  onMount,
} from "solid-js";
import NewerNotice, { type Newer } from "../columns/NewerNotice";
import NewerLoader from "../deck/NewerLoader";
import { locale, plural, t } from "../i18n/locale";
import type { EventSize } from "../note/Event";
import { useToastObstacle } from "../toast-dock";
import Button from "../ui/Button";
import { holdsScroll } from "../ui/scroll-hold";
import VirtualList, {
  type NewerItem,
  NewerItemsProvider,
  type NewerItemsReport,
  scrollToStart,
} from "../ui/VirtualList";
import { ChatMessage, HiddenChatMessage } from "./ChatMessage";

/** 畳む理由。そのまま出す発言は `undefined`。 */
const hiddenReason = (
  visibility: MessageVisibility,
): Exclude<MessageVisibility, "visible"> | undefined =>
  visibility === "visible" ? undefined : visibility;

/** 一番下から、これだけ離れていなければ「一番下にいる」とみなす。 */
const BOTTOM_SLOP = 24;

const dayLabel = (at: number): string => {
  const date = new Date(at * 1000);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(date, today)) return t("chat.view.today");
  if (same(date, yesterday)) return t("chat.view.yesterday");
  return date.toLocaleDateString(locale(), {
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
};

const DaySeparator: Component<{ at: number }> = (props) => (
  <div
    class="c-secondary flex items-center gap-2 px-3 py-2 text-caption"
    role="separator"
  >
    <span class="h-px flex-1 bg-tertiary" />
    {dayLabel(props.at)}
    <span class="h-px flex-1 bg-tertiary" />
  </div>
);

/** 日付の区切りか、1 件の発言。 */
const ChatRowView: Component<{
  row: ChatRow;
  expandMedia: boolean;
  size?: EventSize;
}> = (props) => (
  <Switch>
    <Match when={props.row.type === "day" && props.row}>
      {(day) => <DaySeparator at={day().at} />}
    </Match>
    <Match when={props.row.type === "message" && props.row}>
      {(message) => (
        <>
          <Show when={message().dayAbove}>
            {(at) => <DaySeparator at={at()} />}
          </Show>
          <Show
            when={hiddenReason(message().visibility)}
            fallback={
              <ChatMessage
                event={message().event}
                continued={message().continued}
                expandMedia={props.expandMedia}
                size={props.size}
              />
            }
          >
            {(visibility) => (
              <HiddenChatMessage
                event={message().event}
                visibility={visibility()}
                expandMedia={props.expandMedia}
                size={props.size}
              />
            )}
          </Show>
        </>
      )}
    </Match>
  </Switch>
);

type RowsProps = {
  rows: readonly ChatRow[];
  expandMedia: boolean;
  /** 表示密度。`compact` で発言の文字と余白を詰める。 */
  size?: EventSize;
  paging: Paging;
  settled: boolean;
  /** 繋がらなかったリレーがあるか。発言が 0 件のとき、「まだ無い」と言い切らない。 */
  unreachable?: boolean;
  onLoadOlder: () => void;
  /** 新しい方の取り直し。持つ件数の上限で新しい側を捨てた後だけある。 */
  newerPaging?: NewerPaging;
  onLoadNewer?: () => void;
  /** 一覧に入れずに溜めている新着。 */
  pending?: readonly NewerItem[];
  /** 新しい側を捨てているときだけある。いちばん新しいところから読み直す。 */
  onLatest?: () => void;
  /** 新しい端にいるかが変わったら知らせる。 */
  onAtNewest?: (atNewest: boolean) => void;
};

/** 新しい側の端に置く、取り直しの様子。 */
const NewerEdge: Component<{
  paging: NewerPaging | undefined;
  onReach: (() => void) | undefined;
  edge: "top" | "bottom";
}> = (props) => (
  <Show when={props.paging}>
    {(paging) => (
      <NewerLoader
        paging={paging()}
        onReach={() => props.onReach?.()}
        edge={props.edge}
        noun="message"
      />
    )}
  </Show>
);

/** 古い側の端に置く、取り足しの様子。 */
const PagingStatus: Component<{
  ref: (element: HTMLDivElement) => void;
  paging: Paging;
  hasRows: boolean;
  onLoadOlder: () => void;
}> = (props) => (
  <div ref={props.ref} class="c-secondary px-3 py-3 text-center text-caption">
    <Switch>
      <Match when={props.paging === "waiting" && props.hasRows}>
        {t("chat.view.paging.waiting")}
      </Match>
      <Match when={props.paging === "loading"}>
        {t("chat.view.paging.loading")}
      </Match>
      <Match when={props.paging === "exhausted" && props.hasRows}>
        {t("chat.view.paging.exhausted")}
      </Match>
      <Match when={props.paging === "failed"}>
        <div class="flex flex-col items-center gap-2">
          <p>{t("chat.view.paging.failed")}</p>
          <Button size="sm" onClick={() => props.onLoadOlder()}>
            {t("chat.view.paging.retry")}
          </Button>
        </div>
      </Match>
    </Switch>
  </div>
);

/** 発言が無い・取得中・読めなかったときに、行の代わりに出す。 */
const NoRows: Component<{ settled: boolean; unreachable?: boolean }> = (
  props,
) => (
  <p class="c-secondary p-4 text-center text-caption">
    {!props.settled
      ? t("chat.view.empty.loading")
      : props.unreachable
        ? t("chat.view.empty.unreachable")
        : t("chat.view.empty.none")}
  </p>
);

/**
 * `edge` が見えたら、古い発言を取り足す。最初のページが揃ったときや、取り足しても
 * 端がまだ見えているときは、交わりが変わらないので通知が来ない。取り足しが
 * 落ち着くたびに見張り直して、今の状態をもう一度受け取る。
 */
const loadOlderNear = (
  root: HTMLElement,
  edge: HTMLElement,
  rootMargin: string,
  props: RowsProps,
) => {
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) props.onLoadOlder();
    },
    { root, rootMargin },
  );
  observer.observe(edge);
  onCleanup(() => observer.disconnect());
  createEffect(
    on(
      () => props.paging,
      (paging) => {
        if (paging !== "idle") return;
        observer.unobserve(edge);
        observer.observe(edge);
      },
      { defer: true },
    ),
  );
};

/**
 * 古い順に並べ、新しい発言を下に足す。
 *
 * スクロール領域は `flex-direction: column-reverse` にする。位置の基準が一番下に
 * なるので、開いたときに一番下から始まり、一番下にいれば新しい発言が来ても下に
 * 留まる。上へ古い発言を足しても、読んでいる位置はずれない。
 */
const NewestLastRows: Component<RowsProps> = (props) => {
  let scroller: HTMLDivElement | undefined;
  let top: HTMLDivElement | undefined;
  const [atBottom, setAtBottom] = createSignal(true);
  const [unseen, setUnseen] = createSignal(0);
  createEffect(() => props.onAtNewest?.(atBottom()));
  const waiting = () => unseen() + (props.pending?.length ?? 0);

  const lastKey = () => {
    const last = props.rows.at(-1);
    return last?.type === "message" ? last.key : undefined;
  };
  // 一番下にいないときに新しい発言が来たら、数えて「新しい発言 N 件」を出す。
  createEffect(
    on(lastKey, (key, previous) => {
      if (key === undefined || previous === undefined || key === previous) {
        return;
      }
      // 操作していて動かさなかったときも、一番下にいたまま見えない所へ入る。
      if (!atBottom() || (scroller && holdsScroll(scroller))) {
        setUnseen((count) => count + 1);
      }
    }),
  );

  /** 一番下へ送っている途中。途中で発言が届いても、位置を保たずに下まで送り切る。 */
  let returning = false;
  const lastUnseen = createMemo<number>(
    (previous) =>
      waiting() > 0 || props.onLatest !== undefined ? waiting() : previous,
    0,
  );
  const toBottom = () => {
    props.onLatest?.();
    returning = true;
    scroller?.scrollTo({ top: 0, behavior: "smooth" });
    setUnseen(0);
  };

  onMount(() => {
    const element = scroller;
    if (!element) return;
    // column-reverse では一番下が 0 で、上へ行くほど負になる。
    const update = () => {
      const bottom = element.scrollTop >= -BOTTOM_SLOP;
      setAtBottom(bottom);
      if (bottom) {
        setUnseen(0);
        returning = false;
      }
    };
    element.addEventListener("scroll", update, { passive: true });
    onCleanup(() => element.removeEventListener("scroll", update));

    // column-reverse は下を基準に位置を保つので、発言が増えると見ている発言が上へ
    // 押し上げられる。一番下で追っているとき以外（遡って読んでいる、操作している）は
    // 上からの距離を保ち、見ている発言を動かさない。上に古い発言を足したときは、
    // 下の基準のままで動かないので戻さない。
    // ResizeObserver は描く前に呼ばれるので、動いて戻る様子は見えない。
    const fromTop = () =>
      element.scrollHeight - element.clientHeight + element.scrollTop;
    let kept = fromTop();
    let keptKey = lastKey();
    const keep = () => {
      const key = lastKey();
      const reading = !atBottom() && !returning;
      if (key !== keptKey && (reading || holdsScroll(element))) {
        element.scrollTop =
          kept - (element.scrollHeight - element.clientHeight);
      }
      keptKey = key;
      kept = fromTop();
    };
    const remember = () => {
      kept = fromTop();
    };
    element.addEventListener("scroll", remember, { passive: true });
    onCleanup(() => element.removeEventListener("scroll", remember));
    const content = new ResizeObserver(keep);
    if (element.firstElementChild) content.observe(element.firstElementChild);
    onCleanup(() => content.disconnect());

    if (top) loadOlderNear(element, top, "200px 0px 0px 0px", props);
  });

  return (
    <div class="relative flex min-h-0 flex-1 flex-col">
      {/* スクロールアンカーは切る。仮想リストの行は絶対配置でアンカーにならず、
            ブラウザは上端の「読み込み中」を選んで保つので、一番上で古い発言を足すと
            一番上に留まってしまう。位置は column-reverse の下の基準だけで保つ。 */}
      <div
        ref={scroller}
        data-scroll-container
        class="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-y-contain [overflow-anchor:none]"
      >
        <div class="flex flex-col pb-2">
          <PagingStatus
            ref={(element) => {
              top = element;
            }}
            paging={props.paging}
            hasRows={props.rows.length > 0}
            onLoadOlder={props.onLoadOlder}
          />
          <Show
            when={props.rows.length > 0}
            fallback={
              <NoRows settled={props.settled} unreachable={props.unreachable} />
            }
          >
            <VirtualList
              items={props.rows}
              itemKey={(row) => row.key}
              estimateSize={64}
              reversed
            >
              {(row) => (
                <ChatRowView
                  row={row}
                  expandMedia={props.expandMedia}
                  size={props.size}
                />
              )}
            </VirtualList>
            <NewerEdge
              paging={props.newerPaging}
              onReach={props.onLoadNewer}
              edge="bottom"
            />
          </Show>
        </div>
      </div>
      <Presence
        lazyMount
        unmountOnExit
        present={waiting() > 0 || props.onLatest !== undefined}
        class="motion-pop pointer-events-none absolute inset-x-0 bottom-2 flex justify-center"
      >
        <Button
          variant="primary"
          size="sm"
          class="pointer-events-auto shadow-sm"
          onClick={toBottom}
        >
          {/* 消えていく間に 0 件と出さない。 */}
          {lastUnseen() > 0
            ? plural("chat.view.newMessages", lastUnseen())
            : t("chat.view.latest")}
        </Button>
      </Presence>
    </div>
  );
};

/**
 * 新しい順に並べ、新しい発言を上に足す。タイムラインと同じく、一番上にいれば
 * 新しい発言へ上がり、下を読んでいる間は位置を保って「新しい N 件の発言」を出す。
 * 古い発言は下の端が見えたら取り足す。
 */
const NewestFirstRows: Component<RowsProps> = (props) => {
  let scroller: HTMLDivElement | undefined;
  let bottom: HTMLDivElement | undefined;
  const [newer, setNewer] = createSignal<readonly NewerItem[]>([]);
  const [latest, setLatest] = createSignal<() => void>();
  const reportNewer: NewerItemsReport = (_, report) => {
    setLatest(() => report?.latest);
    setNewer(report?.items ?? []);
  };
  const notice = (): Newer | undefined => {
    const items = newer();
    if (items.length === 0 && !latest()) return undefined;
    return {
      noun: "message",
      count: items.length,
      authors: items.flatMap((item) => (item.author ? [item.author] : [])),
    };
  };
  const toTop = () => {
    latest()?.();
    if (scroller) scrollToStart(scroller);
  };

  onMount(() => {
    if (scroller && bottom) {
      loadOlderNear(scroller, bottom, "0px 0px 200px 0px", props);
    }
  });

  return (
    <div class="relative flex min-h-0 flex-1 flex-col">
      {/* 表示中の行を保つのは VirtualList が受け持つ。ブラウザのスクロールアンカーも
          効かせると、両方が位置を直して行き違う。 */}
      <div
        ref={scroller}
        data-scroll-container
        class="min-h-0 flex-1 overflow-y-auto overscroll-y-contain pt-2 [overflow-anchor:none]"
      >
        <Show
          when={props.rows.length > 0}
          fallback={
            <NoRows settled={props.settled} unreachable={props.unreachable} />
          }
        >
          <NewerEdge
            paging={props.newerPaging}
            onReach={props.onLoadNewer}
            edge="top"
          />
          <NewerItemsProvider value={reportNewer}>
            <VirtualList
              items={props.rows}
              itemKey={(row) => row.key}
              estimateSize={64}
              followsStart={props.newerPaging === undefined}
              newer={{
                noun: "message",
                authorOf: (row) =>
                  row.type === "message" ? row.event.pubkey : undefined,
                pending: props.pending,
                latest: props.onLatest,
              }}
              onAtStart={props.onAtNewest}
            >
              {(row) => (
                <ChatRowView
                  row={row}
                  expandMedia={props.expandMedia}
                  size={props.size}
                />
              )}
            </VirtualList>
          </NewerItemsProvider>
        </Show>
        <PagingStatus
          ref={(element) => {
            bottom = element;
          }}
          paging={props.paging}
          hasRows={props.rows.length > 0}
          onLoadOlder={props.onLoadOlder}
        />
      </div>
      <NewerNotice newer={notice()} onClick={toTop} />
    </div>
  );
};

/**
 * チャンネルの発言と入力欄。発言は仮想リストで、見えている行とその前後だけを置く
 * （遡れる件数が多いので）。入力欄は新しい発言の側に置く。
 */
const ChatView: Component<
  RowsProps & { order: ChatOrder; composer: JSX.Element }
> = (props) => {
  const avoidComposer = useToastObstacle("above");
  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <Show
        when={props.order === "newest-first"}
        fallback={
          <>
            <NewestLastRows {...props} />
            <div
              ref={avoidComposer}
              class="flex shrink-0 flex-col border-primary border-t"
            >
              {props.composer}
            </div>
          </>
        }
      >
        <div class="flex shrink-0 flex-col border-primary border-b">
          {props.composer}
        </div>
        <NewestFirstRows {...props} />
      </Show>
    </div>
  );
};

export default ChatView;
