import { describe, expect, it } from "vite-plus/test";
import {
  buildActivityColumn,
  buildArticleColumn,
  buildChannelColumn,
  buildThreadColumn,
  buildUserColumn,
} from "../deck/column-presets";
import {
  decodeNip19,
  encodeBech32,
  encodeNaddr,
  encodeNevent,
} from "../nostr/nip19";
import type { RelayUrl } from "../relay/relay-connection";
import { embedTargetOfPath, pathOfEmbeddedColumn } from "./embed-path";

const ID = "a".repeat(64);
const OTHER = "b".repeat(64);
const PUBKEY = "c".repeat(64);
const RELAY = "wss://relay.example/" as RelayUrl;
const nevent = encodeNevent({ id: ID, relays: [RELAY], author: PUBKEY }) ?? "";
const naddr =
  encodeNaddr({ identifier: "post", pubkey: PUBKEY, eventKind: 30023 }) ?? "";

describe("embedTargetOfPath", () => {
  it("nevent・note・naddr の URL から、投稿と元の文字列を読む", () => {
    expect(embedTargetOfPath(`/embed/${nevent}`)).toMatchObject({
      entity: nevent,
      ref: { kind: "nevent", id: ID, relays: [RELAY] },
    });
    const note = encodeBech32("note", ID);
    expect(embedTargetOfPath(`/embed/${note}`)?.ref).toEqual({
      kind: "note",
      id: ID,
    });
    expect(embedTargetOfPath(`/embed/${naddr}`)?.ref.kind).toBe("naddr");
  });

  it.each([
    ["人", `/embed/${encodeBech32("npub", PUBKEY)}`],
    ["壊れた文字列", "/embed/nevent1xxxx"],
    ["空", "/embed/"],
    ["余分な区画", `/embed/${nevent}/x`],
    ["埋め込みでないパス", `/${nevent}`],
  ])("%s は投稿として読まない", (_, path) => {
    expect(embedTargetOfPath(path)).toBeUndefined();
  });
});

describe("pathOfEmbeddedColumn", () => {
  const target = embedTargetOfPath(`/embed/${nevent}`);
  if (!target) throw new Error("見本の URL を読めません");
  const opened = (path: string) => decodeNip19(path.slice(1));

  it("埋め込んだ投稿を押したら、リレーの手がかりごと貼られた URL の投稿を開く", () => {
    expect(pathOfEmbeddedColumn(buildThreadColumn(ID), target)).toBe(
      `/${nevent}`,
    );
  });

  it("引用した投稿を押したら、引用元を開く", () => {
    expect(
      opened(pathOfEmbeddedColumn(buildThreadColumn(OTHER), target)),
    ).toMatchObject({ kind: "nevent", id: OTHER });
  });

  it("人・チャンネル・記事を押したら、それぞれを開く", () => {
    expect(
      opened(pathOfEmbeddedColumn(buildUserColumn(PUBKEY), target)),
    ).toEqual({ kind: "npub", pubkey: PUBKEY });
    expect(
      opened(
        pathOfEmbeddedColumn(
          buildChannelColumn(OTHER, undefined, [RELAY]),
          target,
        ),
      ),
    ).toMatchObject({ id: OTHER, eventKind: 40, relays: [RELAY] });
    expect(
      opened(pathOfEmbeddedColumn(buildArticleColumn(PUBKEY, "post"), target)),
    ).toMatchObject({ kind: "naddr", identifier: "post", eventKind: 30023 });
  });

  it("URL で指せないカラムなら、埋め込んだ投稿を開く", () => {
    expect(pathOfEmbeddedColumn(buildActivityColumn(ID), target)).toBe(
      `/${nevent}`,
    );
  });
});
