import {
  channelMessagesSource,
  channelSource,
  chatModerationSource,
} from "@streets/core/deck/column-sources";
import { threadMuteTarget } from "@streets/core/moderation/mute-list";
import {
  CHANNEL_CREATE_KIND,
  CHANNEL_METADATA_KIND,
  channelFrom,
  chatModeration,
} from "@streets/core/nostr/channel";
import { PAGE_SIZE, SECTION_WINDOW } from "@streets/core/read/source";
import type { RelayUrl } from "@streets/core/relay/relay-connection";
import {
  type ChatReplyEvent,
  type ChatRow,
  channelLookupRelays,
  channelReadRelays,
  chatReplyTransition,
  chatRows,
  emptyChatReply,
} from "@streets/core/view/chat";
import {
  type ChatMuteEvent,
  type ChatMuteState,
  chatMuteTransition,
  closedChatMute,
} from "@streets/core/view/chat-mute";
import { type Component, Show, createComputed, createMemo } from "solid-js";
import { createStore, reconcile, unwrap } from "solid-js/store";
import { useEventActions } from "../../actions";
import { chatOrder } from "../../chat-order-setting";
import ChatComposer from "../../chat/ChatComposer";
import ChatMuteDialog from "../../chat/ChatMuteDialog";
import ChatView from "../../chat/ChatView";
import { useListsUnderWarning } from "../../content-warning-setting";
import { t } from "../../i18n/locale";
import { onceTrue } from "../../lazy-part";
import { ComposeMediator } from "../../note/ComposeMediator";
import { useReadLayer } from "../../read-layer";
import { notifyError } from "../../toast";
import { Mediates, type UiEvent, useDispatch } from "../../ui-events";
import Button from "../../ui/Button";
import { createBlockSection, useColumnScope } from "../column-scope";

/**
 * NIP-28 のチャンネル 1 つ。チャンネルの情報・発言・チャット内のミュートを、
 * チャンネルのリレーから読む。返信先を選ぶ段と、送る段（`ComposeMediator`）を持つ。
 */
const ChannelChat: Component<{
  channelId: string;
  /** 開いたときに分かっていたリレー（nevent のヒントなど）。 */
  hints: readonly RelayUrl[];
  /** 何も分からないときに探す、自分の読み込みリレー。 */
  viewerRead: () => readonly RelayUrl[];
  viewer: string;
}> = (props) => {
  const scope = useColumnScope();
  const { store } = useReadLayer();
  const actions = useEventActions();
  const dispatch = useDispatch();
  const listsUnderWarning = useListsUnderWarning();

  const lookupRelays = () =>
    channelLookupRelays({
      hints: props.hints,
      viewerRead: props.viewerRead(),
    });
  const info = createBlockSection({
    source: () => channelSource(props.channelId, lookupRelays()),
    name: "info",
    ignoresMutes: true,
  });
  const channel = createMemo(() => {
    const items = info.items();
    const create = items.find(
      (event) =>
        event.kind === CHANNEL_CREATE_KIND && event.id === props.channelId,
    );
    return create
      ? channelFrom(
          create,
          items.filter((event) => event.kind === CHANNEL_METADATA_KIND),
        )
      : undefined;
  });
  const relays = createMemo(
    () =>
      channelReadRelays({
        metadata: channel()?.metadata.relays ?? [],
        hints: props.hints,
        viewerRead: props.viewerRead(),
      }),
    undefined,
    { equals: (a, b) => a.join() === b.join() },
  );

  const messages = createBlockSection({
    source: () => channelMessagesSource(props.channelId, relays()),
    pageSize: PAGE_SIZE,
    windowSize: SECTION_WINDOW,
    name: "messages",
  });
  const moderation = createBlockSection({
    source: () => chatModerationSource(relays()),
    name: "moderation",
    ignoresMutes: true,
  });

  // 行は key で突き合わせて当てる。作り直した配列をそのまま渡すと、発言やミュートが
  // 1 件届くたびに <For> が全行を作り直し、画像が読み込み直されてちらつく。
  const [view, setView] = createStore<{ rows: ChatRow[] }>({ rows: [] });
  createComputed(() => {
    const visible = messages.items().filter(listsUnderWarning);
    setView(
      "rows",
      reconcile(
        chatRows(
          visible,
          chatModeration(moderation.items()),
          props.viewer,
          chatOrder(),
        ),
        { key: "key" },
      ),
    );
  });

  const pending = () =>
    messages
      .pendingNewer()
      .filter(listsUnderWarning)
      .map((event) => ({ key: event.id, author: event.pubkey }));

  const [reply, setReply] = createStore(emptyChatReply());
  const applyReply = (event: ChatReplyEvent) =>
    setReply(reconcile(chatReplyTransition(unwrap(reply), event)));
  const replyTarget = () =>
    reply.replyTo ? store.get(reply.replyTo) : undefined;
  const [mute, setMute] = createStore<{ state: ChatMuteState }>({
    state: closedChatMute(),
  });
  const applyMute = (event: ChatMuteEvent) => {
    const next = chatMuteTransition(unwrap(mute).state, event);
    setMute("state", reconcile(next));
    return next;
  };
  const sendMute = (state: Exclude<ChatMuteState, { phase: "closed" }>) => {
    if (!actions) return;
    actions
      .muteInChat(
        state.kind,
        { messageId: state.messageId, pubkey: state.pubkey },
        state.reason,
        relays(),
      )
      .then(
        () => applyMute({ type: "chat-mute/sent" }),
        (cause) => {
          applyMute({ type: "chat-mute/failed" });
          notifyError(cause, t("columns.blocks.channel.muteFailed"));
        },
      );
  };

  // アカウントのミュート一覧への追加は MuteMediator が書く。ここでは渡すだけで、渡したら閉じる。
  const muteEverywhere = (
    state: Exclude<ChatMuteState, { phase: "closed" }>,
  ) => {
    const target = store.get(state.messageId);
    if (state.kind === "message" && !target) {
      applyMute({ type: "chat-mute/failed" });
      notifyError(
        new Error(t("columns.blocks.channel.messageNotLoaded")),
        t("columns.blocks.channel.muteFailed"),
      );
      return;
    }
    dispatch({
      type: "mutes/add",
      target:
        state.kind === "message" && target
          ? threadMuteTarget(target)
          : { type: "pubkey", value: state.pubkey },
    });
    applyMute({ type: "chat-mute/sent" });
  };

  const handle = (event: UiEvent): boolean => {
    switch (event.type) {
      case "chat/reply":
      case "chat/cancel-reply":
        applyReply(event);
        return true;
      case "chat-mute/submit": {
        const next = applyMute(event);
        if (next.phase !== "sending") return true;
        if (next.scope === "channel") sendMute(next);
        else muteEverywhere(next);
        return true;
      }
      case "chat-mute/open":
      case "chat-mute/kind":
      case "chat-mute/scope":
      case "chat-mute/reason":
      case "chat-mute/close":
        applyMute(event);
        return true;
      default:
        return false;
    }
  };

  // 閉じる動きを見せるため、一度開いたら残す。
  const muteMounted = onceTrue(() => mute.state.phase !== "closed");

  const name = () => channel()?.metadata.name ?? scope.column().title;

  return (
    <Mediates handle={handle}>
      <ComposeMediator
        failure={t("columns.blocks.channel.writeFailed")}
        send={async (text, media, emoji) => {
          if (!actions) throw new Error("ログインしていません");
          await actions.channelMessage(
            { id: props.channelId, relays: relays() },
            text,
            { replyTo: replyTarget(), media, emoji },
          );
        }}
        onSent={() => applyReply({ type: "compose/sent" })}
      >
        {(state) => (
          <ChatView
            rows={view.rows}
            order={chatOrder()}
            expandMedia={scope.column().expandMedia !== false}
            size={scope.column().density === "compact" ? "compact" : "normal"}
            paging={messages.paging()}
            settled={messages.status().phase === "settled"}
            unreachable={
              (messages.status().incomplete?.unreachableRelays ?? 0) > 0
            }
            onLoadOlder={messages.loadMore}
            newerPaging={messages.newerPaging()}
            onLoadNewer={messages.loadNewer}
            pending={pending()}
            onLatest={
              messages.trimmedNewer() ? messages.jumpToLatest : undefined
            }
            onAtNewest={(atNewest) =>
              messages.setAnchor(atNewest ? "head" : "away")
            }
            composer={
              // ログインしていなければ書く欄の代わりにログインを勧める（書いてから送れないと分かるのを避ける）。
              actions?.viewer ? (
                <ChatComposer
                  state={state}
                  channelName={name()}
                  replyTo={replyTarget()}
                />
              ) : (
                <div class="shrink-0 p-3">
                  <Button
                    size="sm"
                    icon="i-material-symbols:login-rounded"
                    onClick={() =>
                      dispatch({
                        type: "deck/login",
                        reason: t("columns.blocks.channel.loginReason"),
                      })
                    }
                  >
                    {t("columns.blocks.channel.loginToWrite")}
                  </Button>
                </div>
              )
            }
          />
        )}
      </ComposeMediator>
      <Show when={muteMounted()}>
        <ChatMuteDialog
          state={mute.state}
          target={
            mute.state.phase === "closed"
              ? undefined
              : store.get(mute.state.messageId)
          }
        />
      </Show>
    </Mediates>
  );
};

export default ChannelChat;
