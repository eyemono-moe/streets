import {
  type EmbedTarget,
  pathOfEmbeddedColumn,
} from "@streets/core/embed/embed-path";
import type { EmbedSeed } from "@streets/core/embed/embed-seed";
import {
  addressOfNaddr,
  formatEventAddress,
} from "@streets/core/nostr/address";
import { type EventRef, idRefOfPointer } from "@streets/core/nostr/event-refs";
import { createMemoryPersistence } from "@streets/core/read/event-persistence";
import type { EventLookup } from "@streets/core/read/lookups";
import { createReadLayer } from "@streets/core/read/read-layer";
import { normalizeRelayUrl } from "@streets/core/relay/relay-url";
import { createSubscriptionLimits } from "@streets/core/relay/subscription-limits";
import { connectRelay } from "@streets/core/relay/websocket-relay-connection";
import {
  type Accessor,
  type Component,
  Show,
  createEffect,
  createSignal,
  onCleanup,
} from "solid-js";
import { devRelayOverride } from "../dev-relay-override";
import { useEvent } from "../note/use-event";
import { ReadLayerProvider, useReadLayer } from "../read-layer";
import { Mediates, type UiEvent } from "../ui-events";
import EmbedCard from "./EmbedCard";
import { reportHeight } from "./report-height";

/** URL に書かれたリレーのうち聞く本数。URL は誰でも作れるので、書かれた数だけ繋がない。 */
const MAX_HINTS = 4;

const refOf = ({ ref }: EmbedTarget): EventRef | undefined => {
  if (ref.kind !== "naddr") return idRefOfPointer(ref);
  const address = addressOfNaddr(ref);
  return address && { form: "address", address: formatEventAddress(address) };
};

/**
 * 描いた後に削除依頼が届いたら、見つからなかったことにする。`shown` は一度でも描けたか。
 * 消された投稿は、貼った先でも引用文に戻さず「読み込めませんでした」に替える。
 */
const useVisibleEvent = (
  ref: EventRef,
): { lookup: Accessor<EventLookup>; shown: Accessor<boolean> } => {
  const { store } = useReadLayer();
  const lookup = useEvent(() => ref);
  const [hidden, setHidden] = createSignal<string>();
  onCleanup(
    store.subscribe((change) => {
      if (change.type === "hide") setHidden(change.event.id);
    }),
  );
  return {
    lookup: () => {
      const current = lookup();
      return current.phase === "found" && current.event.id === hidden()
        ? { phase: "missing" }
        : current;
    },
    shown: () => lookup().phase === "found",
  };
};

const FoundCard: Component<{ target: EventRef; href: string }> = (props) => {
  const { store } = useReadLayer();
  const { lookup, shown } = useVisibleEvent(props.target);
  const [card, setCard] = createSignal<HTMLDivElement>();
  reportHeight(card, shown);
  createEffect(() => {
    const current = lookup();
    // 1 件だけを長く出しておくので、読み取り層の片付けで捨てさせない。
    if (current.phase === "found") {
      onCleanup(store.retain(() => [current.event.id]));
    }
  });
  return <EmbedCard ref={setCard} lookup={lookup()} href={props.href} />;
};

/**
 * 埋め込みのページの中身。ログインの情報は読まず、署名器も渡さない。端末に溜めた
 * イベントも使わない —— 貼った先のサイトごとに分かれた置き場になり、残しても効かない。
 */
const EmbedScreen: Component<{
  target: EmbedTarget | undefined;
  seed: EmbedSeed;
}> = (props) => {
  const relayOverride = devRelayOverride(window.location.search);
  const readLayer = createReadLayer({
    connect: (url) => connectRelay(url),
    persistence: createMemoryPersistence(),
    maxSubscriptions: createSubscriptionLimits(),
    fallbackRelays: relayOverride,
    allowLocalNetwork: relayOverride !== undefined,
    refuseInsecure: window.location.protocol === "https:",
  });
  onCleanup(() => readLayer.dispose());

  const { seed } = props;
  // 署名は store が確かめ直す。
  for (const { event, relay } of seed.events) readLayer.store.put(event, relay);
  // 削除依頼を Worker が確かめた後なら聞かない。聞くと、そのためだけにリレーへ繋ぐ。
  const lookups = seed.deletionsChecked
    ? { ...readLayer.lookups, requestDeletions: () => {} }
    : readLayer.lookups;

  const { target } = props;
  const ref = target && !seed.deleted ? refOf(target) : undefined;
  if (target && ref) {
    const hints = (target.ref.kind === "note" ? [] : target.ref.relays)
      .flatMap((relay) => normalizeRelayUrl(relay) ?? [])
      .slice(0, MAX_HINTS);
    if (ref.form === "id") {
      for (const relay of hints) readLayer.events.request(ref.id, { relay });
    } else if (hints.length > 0 && seed.events.length === 0) {
      // 住所の要求は既定のリレーにだけ聞くので、手がかりのリレーへは別に聞く。届けば画面に出る。
      const address = target.ref.kind === "naddr" && target.ref;
      if (address) {
        void readLayer.manager.fetchOnce(
          [
            {
              kinds: [address.eventKind],
              authors: [address.pubkey],
              "#d": [address.identifier],
            },
          ],
          { relays: hints },
        );
      }
    }
  }

  const open = (path: string) => {
    window.open(path, "_blank", "noopener");
  };
  // 書く操作はここまで上がってこない（出していない）。残りは開けないので黙って止める。
  const handle = (event: UiEvent): boolean => {
    if (target && event.type === "stack/open") {
      open(pathOfEmbeddedColumn(event.column, target));
    }
    return true;
  };
  const href = () => (target ? `/${target.entity}` : "/");

  return (
    <ReadLayerProvider value={{ ...readLayer, lookups }}>
      <Mediates handle={handle}>
        <Show
          when={ref}
          fallback={<EmbedCard lookup={{ phase: "missing" }} href={href()} />}
        >
          {(ref) => <FoundCard target={ref()} href={href()} />}
        </Show>
      </Mediates>
    </ReadLayerProvider>
  );
};

export default EmbedScreen;
