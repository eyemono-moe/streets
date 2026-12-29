import { buildThreadColumn } from "@streets/core/deck/column-presets";
import type { NostrEvent } from "@streets/core/nostr/event";
import { readZapReceipt } from "@streets/core/zap/zap-receipt";
import { type Component, Show } from "solid-js";
import { locale, t } from "../i18n/locale";
import ActionBar from "../note/ActionBar";
import Avatar from "../note/Avatar";
import { EventRefView, type EventSize } from "../note/Event";
import EventMenu from "../note/EventMenu";
import EventTime from "../note/EventTime";
import QuoteBox from "../note/QuoteBox";
import ReactionList from "../note/ReactionList";
import UserLink from "../note/UserLink";
import { useDispatch } from "../ui-events";
import InfoHint from "../ui/InfoHint";

const isInteractive = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest("a, button, input, textarea, [role='button']") !== null;

const formatSats = (msat: number) =>
  t("zap.notice.sats", {
    amount: Math.floor(msat / 1000).toLocaleString(locale()),
  });

type ZapNoticeProps = {
  receipt: NostrEvent;
  size: EventSize;
  expandMedia?: boolean;
  /**
   * 受領に署名したのが、受け取った人の受け取り先のサーバーかを確かめていない。
   * 確かめていない受領は、誰でも好きな金額で作れる。
   */
  unverified?: boolean;
  /**
   * 投稿と同じアクション欄を出すか。通知では、ほかの反応の通知と高さを揃えるために出さず、
   * 欄の操作もメニューに入れる。
   */
  withActions?: boolean;
};

/**
 * Zap の中身。誰から・いくら・一言と、Zap された投稿を出す。外枠を持たないので、
 * リポストの枠の中にもそのまま置ける。読めない受領は何も描かない。
 */
export const ZapNoticeBody: Component<ZapNoticeProps> = (props) => {
  const zap = () => readZapReceipt(props.receipt);
  // Zap された投稿の作者は宛先なので、見つからなければその人の書き込み先へ聞く。
  const recipient = () =>
    props.receipt.tags.find((tag) => tag[0] === "p")?.[1] ?? "";
  const at = () => new Date(props.receipt.created_at * 1000);
  const hint = () => (
    <Show when={props.unverified}>
      <InfoHint
        icon="i-material-symbols:help-outline-rounded"
        label={t("zap.notice.unverified.label")}
        text={t("zap.notice.unverified.text")}
      />
    </Show>
  );

  return (
    <Show when={zap()}>
      {(current) => (
        <>
          {/* ゆったりは 1 行目に誰から（投稿の見出しと同じ形）、2 行目に金額を大きく出す。
              高密度は金額を同じ行に詰め、入り切らないときは名前から縮める。 */}
          <div
            class="flex min-w-0 items-center"
            classList={{
              "gap-2": props.size === "normal",
              "gap-1.5": props.size === "compact",
            }}
          >
            <span
              class="i-material-symbols:bolt-rounded c-accent-5 shrink-0"
              classList={{
                "size-5": props.size === "normal",
                "size-3.5": props.size === "compact",
              }}
              aria-hidden="true"
            />
            <Avatar
              pubkey={current().sender}
              size={props.size === "normal" ? "compact" : "tiny"}
            />
            <p
              class="c-secondary flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap"
              classList={{
                "flex-1 text-body": props.size === "normal",
                "text-[14px]": props.size === "compact",
              }}
            >
              <UserLink
                pubkey={current().sender}
                class="c-primary min-w-6 truncate font-600"
              />
              <span class="shrink-0">{t("zap.notice.from")}</span>
            </p>
            {/* 金額は切らない。桁が欠けると別の額に読めてしまう。 */}
            <Show when={props.size === "compact"}>
              <span class="-ml-1 flex flex-1 shrink-0 items-center gap-0.5">
                <span class="c-accent-5 whitespace-nowrap text-[14px] font-700">
                  {formatSats(current().amountMsat)}
                </span>
                {hint()}
              </span>
            </Show>
            <EventTime class="shrink-0" at={at()} />
            {/* 引用の中や高密度（compact）には出さない。投稿と揃える。 */}
            <Show when={props.size === "normal"}>
              <EventMenu
                event={props.receipt}
                author={current().sender}
                withActions={props.withActions}
                toolbar={props.withActions ? undefined : []}
              />
            </Show>
          </div>
          <Show when={props.size === "normal"}>
            <div class="flex items-center gap-1">
              <p class="c-accent-5 text-h3 font-700">
                {formatSats(current().amountMsat)}
              </p>
              {hint()}
            </div>
          </Show>
          <Show when={current().message}>
            {(message) => (
              <p
                class="c-primary break-anywhere whitespace-pre-wrap"
                classList={{
                  "text-body": props.size === "normal",
                  "text-[14px]": props.size === "compact",
                }}
              >
                {message()}
              </p>
            )}
          </Show>
          <Show when={current().targetId}>
            {(targetId) => (
              <QuoteBox>
                <EventRefView
                  target={{ form: "id", id: targetId(), pubkey: recipient() }}
                  size="compact"
                  expandMedia={props.expandMedia}
                />
              </QuoteBox>
            )}
          </Show>
          <Show when={props.withActions && props.size === "normal"}>
            <ReactionList event={props.receipt} />
            <ActionBar event={props.receipt} />
          </Show>
        </>
      )}
    </Show>
  );
};

/**
 * 通知やタイムラインに流れる Zap。押すと Zap された投稿のスレッドを開く。
 * 1 件ずつ出し、リアクションのようにはまとめない（一言が添えられることが多いため）。
 */
const ZapNotice: Component<ZapNoticeProps> = (props) => {
  const dispatch = useDispatch();
  const targetId = () => readZapReceipt(props.receipt)?.targetId;

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- キーボードでスレッドを開く経路はまだ無い（押せるのはポインタだけ）
    <article
      class="flex flex-col bg-primary"
      classList={{ "cursor-pointer": targetId() !== undefined }}
      onClick={(event) => {
        const id = targetId();
        if (!id || isInteractive(event.target)) return;
        if (
          event.target instanceof Element &&
          event.target.closest("article") !== event.currentTarget
        ) {
          return;
        }
        dispatch({
          type: "stack/open",
          column: buildThreadColumn(id),
          from: id,
        });
      }}
    >
      <div
        class="offscreen-skip flex flex-col gap-2"
        classList={{
          "p-3": props.size === "normal",
          "p-2": props.size === "compact",
        }}
      >
        <ZapNoticeBody {...props} />
      </div>
    </article>
  );
};

export default ZapNotice;
