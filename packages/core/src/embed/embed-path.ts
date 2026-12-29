import type { ColumnDef } from "../deck/deck";
import { FOLLOW_SET_KIND } from "../lists/follow-set";
import { CHANNEL_CREATE_KIND } from "../nostr/channel";
import { LONG_FORM_KIND } from "../nostr/long-form";
import {
  type Nip19Ref,
  decodeNip19,
  encodeBech32,
  encodeNaddr,
  encodeNevent,
} from "../nostr/nip19";

/** 埋め込みのページの置き場所。貼られた HTML から読まれるので、後から変えない。 */
export const EMBED_PATH = "/embed/";

export type EmbedRef = Extract<Nip19Ref, { kind: "note" | "nevent" | "naddr" }>;

/** 埋め込む投稿。`entity` は URL に書かれた文字列のままで、リレーの手がかりも残る。 */
export type EmbedTarget = { entity: string; ref: EmbedRef };

/** `/embed/nevent1…` のパスが指す投稿。投稿を指さないもの（人など）は undefined。 */
export const embedTargetOfPath = (
  pathname: string,
): EmbedTarget | undefined => {
  if (!pathname.startsWith(EMBED_PATH)) return undefined;
  const entity = pathname.slice(EMBED_PATH.length);
  const ref = decodeNip19(entity);
  switch (ref?.kind) {
    case "note":
    case "nevent":
    case "naddr":
      return { entity, ref };
    default:
      return undefined;
  }
};

const entityOfSource = (column: ColumnDef): string | undefined => {
  const { source } = column;
  switch (source.kind) {
    case "user":
      return encodeBech32("npub", source.pubkey);
    case "thread":
      return encodeNevent({ id: source.focus, relays: column.knownRelays });
    case "channel":
      return encodeNevent({
        id: source.id,
        relays: source.relays,
        eventKind: CHANNEL_CREATE_KIND,
      });
    case "article":
      return encodeNaddr({
        identifier: source.identifier,
        pubkey: source.pubkey,
        eventKind: LONG_FORM_KIND,
        relays: source.relays,
      });
    case "follow-set":
      return encodeNaddr({
        identifier: source.identifier,
        pubkey: source.pubkey,
        eventKind: FOLLOW_SET_KIND,
      });
    default:
      return undefined;
  }
};

/**
 * 埋め込みの中を押したときに Streets で開く URL のパス。`column` はアプリなら重ねて
 * 開くカラム。URL で指せないカラムと、埋め込んだ投稿そのものは、貼られた URL の
 * 投稿を開く —— 作り直すとリレーの手がかりが落ちる。
 */
export const pathOfEmbeddedColumn = (
  column: ColumnDef,
  target: EmbedTarget,
): string => {
  const { ref } = target;
  const { source } = column;
  const itself =
    ref.kind !== "naddr" && source.kind === "thread" && source.focus === ref.id;
  return `/${(itself ? undefined : entityOfSource(column)) ?? target.entity}`;
};
