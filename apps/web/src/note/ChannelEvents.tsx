import { buildChannelColumn } from "@streets/core/deck/column-presets";
import {
  CHANNEL_CREATE_KIND,
  type Channel,
  channelFrom,
  channelOf,
} from "@streets/core/nostr/channel";
import type { NostrEvent } from "@streets/core/nostr/event";
import { relaysSeenOn } from "@streets/core/read/seen-relays";
import { type Component, Show } from "solid-js";
import ChannelPicture from "../chat/ChannelPicture";
import { t } from "../i18n/locale";
import { useReadLayer } from "../read-layer";
import { useDispatch } from "../ui-events";
import Button from "../ui/Button";
import ActionBar from "./ActionBar";
import AuthorNames from "./AuthorNames";
import Avatar from "./Avatar";
import { type EventSize, NoteContent } from "./Event";
import EventMenu from "./EventMenu";
import EventTime from "./EventTime";
import ReactionList from "./ReactionList";
import { useEvent } from "./use-event";

/** kind:41 が指しているチャンネル（kind:40）の id。 */
const channelIdOfUpdate = (event: NostrEvent): string | undefined =>
  event.tags.find(
    (tag) => tag[0] === "e" && /^[0-9a-f]{64}$/.test(tag[1] ?? ""),
  )?.[1];

/** その id のチャンネルを引く。kind:41 を渡せば、その書き換えも当てる。 */
const useChannel = (
  id: () => string | undefined,
  update?: () => NostrEvent | undefined,
) => {
  const lookup = useEvent(() => ({ form: "id", id: id() ?? "" }));
  return (): Channel | undefined => {
    const current = lookup();
    if (
      current.phase !== "found" ||
      current.event.kind !== CHANNEL_CREATE_KIND
    ) {
      return undefined;
    }
    const extra = update?.();
    return channelFrom(current.event, extra ? [extra] : []);
  };
};

/** `from` は押したイベント。それを受け取ったリレーも足すので、チャンネルの情報にリレーが無くても読める。 */
const useOpenChannel = () => {
  const dispatch = useDispatch();
  const { store } = useReadLayer();
  return (channel: Channel, from: NostrEvent) =>
    dispatch({
      type: "stack/open",
      column: buildChannelColumn(channel.id, channel.metadata.name, [
        ...new Set([
          ...channel.metadata.relays,
          ...relaysSeenOn(store, from.id),
        ]),
      ]),
    });
};

type ChannelProps = { event: NostrEvent; size: EventSize };

/**
 * チャンネルそのもの（kind:40）と、その情報の書き換え（kind:41）の中身。検索の結果などに
 * 出たときに、チャンネルとして見せて開けるようにする。外枠を持たないので、リポストの
 * 枠の中にもそのまま置ける。
 */
export const ChannelInfo: Component<ChannelProps> = (props) => {
  const open = useOpenChannel();
  const created = () =>
    props.event.kind === CHANNEL_CREATE_KIND
      ? channelFrom(props.event, [])
      : undefined;
  const updated = useChannel(
    () =>
      props.event.kind === CHANNEL_CREATE_KIND
        ? undefined
        : channelIdOfUpdate(props.event),
    () => props.event,
  );
  const channel = () => created() ?? updated();
  return (
    <>
      <Show when={props.event.kind !== CHANNEL_CREATE_KIND}>
        <p class="c-secondary flex min-w-0 items-center gap-1.5 text-caption">
          <span
            class="i-material-symbols:edit-square-outline-rounded size-3.5 shrink-0"
            aria-hidden="true"
          />
          {t("note.channel.metadataChanged")}
        </p>
      </Show>
      <Show
        when={channel()}
        fallback={
          <p class="c-secondary text-caption">{t("note.channel.loading")}</p>
        }
      >
        {(current) => (
          <div class="flex items-center gap-2.5">
            <ChannelPicture
              url={current().metadata.picture}
              class={
                props.size === "compact"
                  ? "size-8 rounded-2"
                  : "size-10 rounded-2"
              }
            />
            <div class="flex min-w-0 flex-1 flex-col">
              <span class="c-primary truncate font-600 text-body">
                {current().metadata.name ?? t("note.channel.unnamed")}
              </span>
              <span class="c-secondary truncate text-caption">
                {current().metadata.about ?? t("note.channel.noAbout")}
              </span>
            </div>
            {/* 本文に埋め込んだとき（compact）も開けるようにする。 */}
            <Button
              size="sm"
              icon="i-material-symbols:forum-outline-rounded"
              onClick={() => open(current(), props.event)}
            >
              {t("note.channel.open")}
            </Button>
          </div>
        )}
      </Show>
    </>
  );
};

export const ChannelCard: Component<ChannelProps> = (props) => (
  <article class="flex flex-col gap-2 bg-primary p-3">
    <ChannelInfo {...props} />
  </article>
);

type ChannelMessageProps = {
  event: NostrEvent;
  size: EventSize;
  expandMedia?: boolean;
};

/**
 * チャンネルでの発言（kind:42）の中身。どのチャンネルの発言かを上に出し、押すとその
 * チャンネルを開く。返信は kind:1 ではなくチャンネルの中で書くものなので、ここでは
 * 出さない（メニューにもアクション欄にも `onReply` を渡さない）。
 * 外枠を持たないので、リポストの枠の中にもそのまま置ける。
 */
export const ChannelMessage: Component<ChannelMessageProps> = (props) => {
  const open = useOpenChannel();
  const channel = useChannel(() => channelOf(props.event));
  const date = () => new Date(props.event.created_at * 1000);
  return (
    <>
      <Show
        when={channel()}
        fallback={
          <p class="c-secondary flex items-center gap-1.5 text-caption">
            <span
              class="i-material-symbols:forum-outline-rounded size-3.5 shrink-0"
              aria-hidden="true"
            />
            {t("note.channel.message")}
          </p>
        }
      >
        {(current) => (
          <button
            type="button"
            class="c-secondary flex min-w-0 cursor-pointer items-center gap-1.5 bg-transparent p-0 text-left text-caption hover:underline"
            onClick={() => open(current(), props.event)}
          >
            <span
              class="i-material-symbols:forum-outline-rounded size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span class="min-w-0 truncate">
              {t("note.channel.messageIn", {
                name: current().metadata.name ?? t("note.channel.unnamed"),
              })}
            </span>
          </button>
        )}
      </Show>
      <div class="flex gap-2.5">
        <Avatar
          pubkey={props.event.pubkey}
          size={props.size === "compact" ? "compact" : "normal"}
        />
        <div class="flex min-w-0 flex-1 flex-col gap-1.5">
          <div class="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-1.5">
            <AuthorNames pubkey={props.event.pubkey} size={props.size} />
            <EventTime at={date()} />
            {/* 引用の中（compact）には出さない。開いた先で操作する。 */}
            <Show when={props.size === "normal"}>
              <EventMenu event={props.event} withActions />
            </Show>
          </div>
          <NoteContent
            event={props.event}
            size={props.size}
            expandMedia={props.expandMedia}
            longBody="expand"
          />
          <Show when={props.size === "normal"}>
            <ReactionList event={props.event} />
            <ActionBar event={props.event} />
          </Show>
        </div>
      </div>
    </>
  );
};

export const ChannelMessageCard: Component<ChannelMessageProps> = (props) => (
  <article class="flex flex-col gap-2 bg-primary p-3">
    <ChannelMessage {...props} />
  </article>
);
