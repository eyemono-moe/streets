import { HoverCard } from "@ark-ui/solid/hover-card";
import { type Component, type JSX, Show } from "solid-js";
import { useEmbedded } from "../embed/embedded";
import { Portal } from "../ui/Portal";
import { userCardHover } from "../user-card-hover-setting";
import UserCard from "./UserCard";

/**
 * 押せる要素をそのままトリガーにするための、Ark UI から渡ってくる props。
 * 戻り値の要素型は Ark UI 側が `any` で持つので、そこに合わせる。
 */
export type HoverTrigger = (
  userProps?: JSX.IntrinsicElements["button"],
  // Ark UI の `asChild` の型に合わせる
) => JSX.HTMLAttributes<any>;

/**
 * 名前やアイコンに触れると名刺を出す。既にある押せる要素をそのまま
 * トリガーにする —— 包む要素を増やすと、行の高さやアイコンの sticky が崩れる。
 * 名刺を出さない設定のときも、押せる要素はそのまま描く（押すとカラムが開く）。
 * 埋め込みでも出さない。枠の外へはみ出せず、切れて見える。
 */
const UserCardHover: Component<{
  pubkey: string;
  trigger: (props: HoverTrigger) => JSX.Element;
}> = (props) => (
  <Show
    when={!useEmbedded() && userCardHover()}
    fallback={props.trigger((triggerProps) => triggerProps ?? {})}
  >
    {/*
      lazyMount/unmountOnExit が無いと、閉じている間も中身を作り続けて
      1 カラムぶんの DOM が何倍にもなる（投稿 1 件ごとに 2 か所ある）。
    */}
    <HoverCard.Root lazyMount unmountOnExit openDelay={400} closeDelay={120}>
      <HoverCard.Trigger asChild={props.trigger} />
      <Portal>
        <HoverCard.Positioner>
          <HoverCard.Content class="motion-pop overflow-hidden rounded-3 border border-control bg-primary shadow-[0_8px_24px_rgba(0,0,0,0.18)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.6)]">
            <UserCard pubkey={props.pubkey} />
          </HoverCard.Content>
        </HoverCard.Positioner>
      </Portal>
    </HoverCard.Root>
  </Show>
);

export default UserCardHover;
