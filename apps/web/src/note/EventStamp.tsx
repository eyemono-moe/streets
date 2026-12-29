import type { NostrEvent } from "@streets/core/nostr/event";
import { type Component, Show } from "solid-js";
import { useEmbedded } from "../embed/embedded";
import type { EventSize } from "./Event";
import EventMenu from "./EventMenu";
import EventTime from "./EventTime";

/**
 * 見出しの右端に置く、出した時刻とメニュー。埋め込みでは時刻を下の行に出すので、
 * 代わりにどこの投稿かが分かるロゴを置く。
 */
const EventStamp: Component<{
  event: NostrEvent;
  size: EventSize;
  withActions?: boolean;
}> = (props) => {
  const date = () => new Date(props.event.created_at * 1000);
  const embedded = useEmbedded();
  return (
    <Show
      when={!(embedded && props.size === "normal")}
      fallback={
        <span
          class="i-streets:logo size-5 shrink-0 self-start"
          role="img"
          aria-label="Streets"
        />
      }
    >
      <EventTime at={date()} />
      {/* 引用の中（compact）には出さない。開いた先で操作する。 */}
      <Show when={props.size === "normal"}>
        <EventMenu event={props.event} withActions={props.withActions} />
      </Show>
    </Show>
  );
};

export default EventStamp;
