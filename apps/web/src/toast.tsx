import {
  Toast,
  Toaster,
  createToaster,
  useToastContext,
} from "@ark-ui/solid/toast";
import {
  type Component,
  type JSX,
  Match,
  Show,
  Switch,
  onCleanup,
} from "solid-js";
import { isMultiColumn } from "./deck-layout-setting";
import { trackSideDrag } from "./deck/menu-drag";
import { pipOpen } from "./deck/pip-window";
import { t } from "./i18n/locale";
import SignerWaitToast, { type SignerWaitToastMeta } from "./SignerWaitToast";
import { createToastDock } from "./toast-dock";
import Button from "./ui/Button";
import IconButton from "./ui/IconButton";
import { Portal } from "./ui/Portal";
import { actionErrorMessage, wasReported } from "./write-errors";
import { showWriteProgress } from "./write-progress-setting";
import WriteQueueToast, {
  type WriteQueueToastMeta,
} from "./write-queue/WriteQueueToast";
import WriteProgressToast, { type WriteToastMeta } from "./WriteProgressToast";

/** 済んだ知らせは、目の端で読めれば足りる。 */
export const SAVED_DURATION_MS = 2500;
/** 失敗や、届かなかったリレーがあるときは、理由を読めるだけ長く出す。 */
export const TROUBLE_DURATION_MS = 8000;

type AppToaster = ReturnType<typeof createToaster>;

/**
 * 1 列の表示では上に出さない。最新の投稿と、メニューや設定のある上のバーに重なる。
 * 下の投稿ボタンやバーを避ける距離は、`NarrowToastStack` が測って CSS 変数で渡す。
 */
export const createAppToaster = (wide: boolean): AppToaster =>
  createToaster({
    placement: wide ? "bottom-end" : "bottom",
    offsets: wide
      ? "1rem"
      : {
          top: "0px",
          left: "0.75rem",
          bottom: "var(--toast-bottom)",
          // 測った距離には右の余白（ノッチ）も入っている。Ark UI が足す分を引いておく。
          right: "calc(var(--toast-right) - env(safe-area-inset-right, 0px))",
        },
    // 重ねて奥を少しだけ覗かせ、ポインタを乗せたら広げる。
    overlap: true,
    gap: 8,
  });

// 置き場所は作るときにしか決められないので、並べ方ごとに 1 つずつ持ち、
// 新しい知らせをいまの並べ方の方へ出す。
const multiToaster = createAppToaster(true);
const singleToaster = createAppToaster(false);
const currentToaster = () => (isMultiColumn() ? multiToaster : singleToaster);
// ピクチャーインピクチャーはカラム 1 本の幅で、1 列の画面と同じ出し方をする。
// 元のタブの置き場所は変えたくないので、ピクチャーインピクチャーには別の置き場を持ち、同じ id で写す。
const pipToaster = createAppToaster(false);
// 写しの知らせは元の側が受ける。両方から呼ぶと、閉じた知らせが 2 回届く。
const mirrored = <T extends object>(options: T): T => ({
  ...options,
  onStatusChange: undefined,
});
// どちらかで閉じたら（押して閉じた・時間が来た）、もう片方も同じ動きで閉じる。
// 閉じ終えた側は見えなくなっているので、閉じた知らせが行き来し続けることはない。
const closeTogether = (from: AppToaster, others: readonly AppToaster[]) =>
  from.subscribe((data: { id?: string; dismiss?: boolean }) => {
    const id = data.id;
    if (!data.dismiss || id === undefined) return;
    for (const other of others) if (other.isVisible(id)) other.dismiss(id);
  });
closeTogether(pipToaster, [multiToaster, singleToaster]);
closeTogether(multiToaster, [pipToaster]);
closeTogether(singleToaster, [pipToaster]);
// 並べ方を変える前に出したものは、出した方で書き換え・片付ける。
const holding = (id: string) =>
  [multiToaster, singleToaster].find((t) => t.isVisible(id)) ??
  currentToaster();

/**
 * 失敗の知らせは 1 か所に集める。ボタンごとに文言を置くと、押した場所ごとに
 * 出方が変わり、狭いカラムでは行が押し出されて本文が動く。
 */
export const toaster: Pick<
  AppToaster,
  "create" | "update" | "remove" | "isVisible"
> = {
  create: (options) => {
    const id = currentToaster().create(options);
    if (pipOpen()) pipToaster.create({ ...mirrored(options), id });
    return id;
  },
  update: (id, options) => {
    if (pipToaster.isVisible(id)) {
      pipToaster.update(
        id,
        typeof options === "function"
          ? (previous) => mirrored(options(previous))
          : mirrored(options),
      );
    }
    return holding(id).update(id, options);
  },
  isVisible: (id) =>
    multiToaster.isVisible(id) ||
    singleToaster.isVisible(id) ||
    pipToaster.isVisible(id),
  remove: (id) => {
    multiToaster.remove(id);
    pipToaster.remove(id);
    return singleToaster.remove(id);
  },
};

/** 済んだことを短く知らせる（保存など、すぐ消えてよいもの）。 */
export const notifySaved = (title: string): void => {
  // 進み具合を出しているなら、そのトーストがもう「保存しました」と言っている。
  if (showWriteProgress()) return;
  toaster.create({ type: "success", title, duration: SAVED_DURATION_MS });
};

/** コピーなど、書き込み進捗とは無関係な操作の成功を知らせる。 */
export const notifySuccess = (title: string): void => {
  toaster.create({ type: "success", title, duration: SAVED_DURATION_MS });
};

/** 失敗でも成功でもない案内（ログインすればできる、など）。 */
export const notifyInfo = (title: string, description?: string): void => {
  toaster.create({
    type: "info",
    title,
    description,
    duration: SAVED_DURATION_MS,
  });
};

/** できたが、うまく働かないかもしれないことを知らせる。読めるだけ長く出す。 */
export const notifyWarning = (title: string, description?: string): void => {
  toaster.create({
    type: "warning",
    title,
    description,
    duration: TROUBLE_DURATION_MS,
  });
};

/** 操作が失敗したことを知らせる。理由の文言は `actionErrorMessage` に揃える。 */
export const notifyError = (cause: unknown, what?: string): void => {
  // 書き込みの進み具合のトーストが、もう同じ失敗を出している。
  if (wasReported(cause)) return;
  toaster.create({
    type: "error",
    title: what ?? t("app.actionFailed.generic"),
    description: actionErrorMessage(cause),
    duration: TROUBLE_DURATION_MS,
  });
};

const CloseButton: Component = () => (
  <Toast.CloseTrigger
    asChild={(trigger) => (
      <IconButton
        {...trigger()}
        icon="i-material-symbols:close-rounded"
        label={t("app.toast.close")}
        roomy
      />
    )}
  />
);

/** 左へ払うと、指に付いて動いて消える。途中で戻せば元の位置へ帰る。 */
const useSwipeAway = () => {
  const toast = useToastContext();
  return (el: HTMLElement): void => {
    const stop = trackSideDrag(el, {
      toward: "left",
      accepts: () => true,
      width: () => el.offsetWidth,
      move: (shown) => {
        // 指を置いている間に時間が来て消えないようにする。
        if (el.dataset.swiping === undefined) toast().pause();
        el.dataset.swiping = "";
        el.style.transform = `translateX(${(shown - 1) * 100}%)`;
      },
      end: (stay) => {
        delete el.dataset.swiping;
        if (stay) {
          el.style.transform = "";
          toast().resume();
          return;
        }
        // Ark UI は閉じるときに下へ動かす。払った向きと混ざって斜めに抜けるので、縦は止める。
        el.style.translate = getComputedStyle(el).translate;
        el.style.transform = "translateX(calc(-100% - 1rem))";
        toast().dismiss();
      },
    });
    onCleanup(stop);
  };
};

/**
 * 重なりの位置・大きさ・濃さは Ark UI が CSS 変数で渡すだけなので、ここで当てる。
 * 奥のトーストは手前と同じ高さに揃えられるので、中身は隠して枠だけを覗かせる。
 * 外枠ははみ出しを切らない。Ark UI が置く、トーストの間の隙間を埋める箱が外へ出ている。
 */
const ToastCard: Component<{ narrow: boolean; children: JSX.Element }> = (
  props,
) => {
  const swipeAway = useSwipeAway();
  return (
    <Toast.Root
      ref={(el: HTMLElement) => {
        if (props.narrow) swipeAway(el);
      }}
      class="rounded-2 border border-control bg-primary shadow-[0_8px_24px_rgba(0,0,0,0.18)] [transition-property:translate,transform,scale,opacity,height] duration-180 ease-out data-[swiping]:duration-0 [scale:var(--scale)] [translate:var(--x)_var(--y)] h-[var(--height)] opacity-[var(--opacity)] z-[var(--z-index)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.6)]"
      classList={{
        "w-full max-w-100": props.narrow,
        "w-80 max-w-[calc(100vw-2rem)]": !props.narrow,
      }}
    >
      <div class="flex h-full items-start gap-2 overflow-hidden p-3 transition-opacity duration-150 [[data-overlap][data-sibling]>&]:opacity-0">
        {props.children}
      </div>
    </Toast.Root>
  );
};

/** `toaster` に積まれたトーストを並べる。ストーリーでは別の `toaster` を渡す。 */
export const ToastStack: Component<{
  toaster: AppToaster;
  narrow?: boolean;
}> = (props) => (
  <Toaster toaster={props.toaster}>
    {(toast) => (
      <ToastCard narrow={props.narrow === true}>
        <Switch
          fallback={
            <>
              <span
                class="size-4.5 shrink-0"
                classList={{
                  "i-material-symbols:error-outline-rounded c-danger":
                    toast().type !== "success" &&
                    toast().type !== "info" &&
                    toast().type !== "warning",
                  "i-material-symbols:warning-outline-rounded c-status-warn":
                    toast().type === "warning",
                  "i-material-symbols:check-circle-outline-rounded c-accent-5":
                    toast().type === "success",
                  "i-material-symbols:info-outline-rounded c-accent-5":
                    toast().type === "info",
                }}
                aria-hidden="true"
              />
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <Toast.Title class="c-primary font-600 text-body">
                  {toast().title}
                </Toast.Title>
                <Show when={toast().description}>
                  <Toast.Description class="c-secondary break-anywhere text-caption">
                    {toast().description}
                  </Toast.Description>
                </Show>
                <Show when={toast().action}>
                  {(action) => (
                    <Toast.ActionTrigger
                      asChild={(trigger) => (
                        <Button
                          {...trigger()}
                          size="sm"
                          class="mt-1 self-start"
                        >
                          {action().label}
                        </Button>
                      )}
                    />
                  )}
                </Show>
              </div>
            </>
          }
        >
          <Match
            when={(toast().meta as Partial<WriteToastMeta> | undefined)?.write}
          >
            {(write) => (
              <div class="min-w-0 flex-1">
                <WriteProgressToast meta={write()} />
              </div>
            )}
          </Match>
          <Match
            when={
              (toast().meta as Partial<WriteQueueToastMeta> | undefined)
                ?.writeQueue
            }
          >
            {(queue) => (
              <div class="min-w-0 flex-1">
                <WriteQueueToast summary={queue()} />
              </div>
            )}
          </Match>
          <Match
            when={
              (toast().meta as Partial<SignerWaitToastMeta> | undefined)
                ?.signerWait
            }
          >
            {(wait) => (
              <div class="min-w-0 flex-1">
                <SignerWaitToast meta={wait()} />
              </div>
            )}
          </Match>
        </Switch>
        <CloseButton />
      </ToastCard>
    )}
  </Toaster>
);

/** 1 列の画面とピクチャーインピクチャーの置き場。投稿ボタンの左か、下のバーや入力欄の上に出す。 */
export const NarrowToastStack: Component<{ toaster: AppToaster }> = (props) => {
  const dock = createToastDock();
  return (
    <div
      style={{
        "--toast-bottom": `${dock().bottom}px`,
        "--toast-right": `${dock().right}px`,
      }}
    >
      <ToastStack toaster={props.toaster} narrow />
    </div>
  );
};

/**
 * 画面のどこか 1 つに置く。トーストはここへ出る。`#root` は `isolation: isolate` で
 * 重なりを閉じているので、その中に置くとダイアログ（body 直下に出る）より後ろになる。
 * body へ出して、どの画面の上にも出るようにする。
 */
export const ErrorToaster: Component = () => (
  <Portal>
    <ToastStack toaster={multiToaster} />
    <NarrowToastStack toaster={singleToaster} />
  </Portal>
);

/**
 * ピクチャーインピクチャーの中の置き場。ピクチャーインピクチャーを開いている間の知らせを、元のタブと同じ id で写して出す。
 * 開く前から出ていた知らせは、元のタブにだけ残る。
 */
export const PipToaster: Component = () => (
  <Portal>
    <NarrowToastStack toaster={pipToaster} />
  </Portal>
);
