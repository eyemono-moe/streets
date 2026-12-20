import type { NostrEvent } from "@streets/core/nostr/event";
import { type ParentComponent, Show } from "solid-js";
import ActionBar from "../note/ActionBar";
import Avatar from "../note/Avatar";
import type { EventSize } from "../note/Event";
import EventStamp from "../note/EventStamp";
import ReactionList from "../note/ReactionList";
import UserLink from "../note/UserLink";
import ListPicture from "./ListPicture";

/**
 * 流れてきたリスト 1 件。投稿の行と同じ骨格で、アイコンの位置にリストの画像、
 * 名前の位置に題名を置く。作った人は題名の下に小さく出す —— 投稿と同じく
 * 作った人を見出しにすると、リストの中にも作った人が出て 2 回になる。
 * 種類ごとの中身は `children` で足す。
 */
const ListRow: ParentComponent<{
  event: NostrEvent;
  size: EventSize;
  title: string;
  image?: string;
  /** 画像が無いときの印。 */
  icon?: string;
  /** 「12 人」「8 件」など。 */
  count?: string;
  description?: string;
  /**
   * 投稿と同じ操作の欄（返信・リポスト・リアクションなど）を出すか。流れてきたイベントとして
   * 描くリストに出し、アプリのデータのように人に向けて出したものでないカードには出さない。
   */
  withActions?: boolean;
}> = (props) => (
  <div
    class="flex items-start"
    classList={{
      "gap-3": props.size === "normal",
      "gap-2": props.size === "compact",
    }}
  >
    <ListPicture
      url={props.image}
      icon={props.icon}
      class={props.size === "normal" ? "size-10 rounded-2" : "size-8 rounded-2"}
    />
    <div
      class="flex min-w-0 flex-1 flex-col"
      classList={{
        "gap-2": props.size === "normal",
        "gap-1.5": props.size === "compact",
      }}
    >
      <div class="flex min-w-0 flex-col gap-0.5">
        {/*
          格子にすると、細いカラムで題名の列が 1 文字の幅まで縮み、縦に並んでしまう。
          投稿の見出しと同じく題名に最低の幅を取らせ、入らなければ時刻を次の行へ送る。
        */}
        <div class="flex flex-wrap items-start gap-x-1.5">
          <span
            class="c-primary min-w-0 flex-[1_1_5rem] break-anywhere font-600"
            classList={{
              "text-body": props.size === "normal",
              "text-[14px]": props.size === "compact",
            }}
          >
            {props.title}
          </span>
          <div class="ml-auto flex min-w-0 items-start">
            <EventStamp
              event={props.event}
              size={props.size}
              withActions={props.withActions}
            />
          </div>
        </div>
        <span class="c-secondary flex min-w-0 items-center gap-1 text-caption">
          <Avatar pubkey={props.event.pubkey} size="tiny" static />
          <span class="flex min-w-0">
            <UserLink pubkey={props.event.pubkey} class="min-w-0 truncate" />
            <Show when={props.count}>
              {(count) => <span class="shrink-0">・{count()}</span>}
            </Show>
          </span>
        </span>
      </div>
      <Show when={props.description}>
        {(description) => (
          <p class="c-secondary break-anywhere whitespace-pre-wrap text-caption">
            {description()}
          </p>
        )}
      </Show>
      {props.children}
      {/* 引用の中（compact）は読むためのもので、そこから操作させない。 */}
      <Show when={props.withActions && props.size === "normal"}>
        <ReactionList event={props.event} />
        <ActionBar event={props.event} />
      </Show>
    </div>
  </div>
);

export default ListRow;
