import { describe, expect, it } from "vite-plus/test";
import type { NostrEvent } from "../nostr/event";
import { encodeBech32 } from "../nostr/nip19";
import {
  type EmbedSeed,
  embedReferences,
  embedSeedScript,
  parseEmbedSeed,
} from "./embed-seed";

const hex = (char: string) => char.repeat(64);
const event = (fields: Partial<NostrEvent>): NostrEvent => ({
  id: hex("1"),
  pubkey: hex("a"),
  created_at: 100,
  kind: 1,
  tags: [],
  content: "",
  sig: "f".repeat(128),
  ...fields,
});

describe("embedSeedScript", () => {
  const seed: EmbedSeed = {
    events: [
      {
        event: event({ content: "</script><script>alert(1)</script><!--" }),
        relay: "wss://a.example/",
      },
    ],
    deletionsChecked: true,
  };

  it("本文にタグが書かれていても、要素の外へ出さない", () => {
    const body = embedSeedScript(seed)
      .replace(/^<script [^>]*>/, "")
      .replace(/<\/script>$/, "");
    expect(body).not.toContain("<");
    expect(parseEmbedSeed(body)).toEqual(seed);
  });
});

describe("parseEmbedSeed", () => {
  it.each([null, "", "{", "null", "[]", '{"events":1}'])(
    "%s は、何も入っていないことにする",
    (json) => {
      expect(parseEmbedSeed(json)).toEqual({
        events: [],
        deletionsChecked: false,
      });
    },
  );
});

describe("embedReferences", () => {
  it("引用は、本文とタグの両方にあっても 1 回だけ数える", () => {
    const { refs } = embedReferences(
      event({
        content: `nostr:${encodeBech32("note", hex("2"))}`,
        tags: [["q", hex("2"), "wss://a.example"]],
      }),
    );
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({ form: "id", id: hex("2") });
  });

  it("書いた人と、本文で名前を出した人を返す", () => {
    const { pubkeys } = embedReferences(
      event({ content: `nostr:${encodeBech32("npub", hex("b"))} さん` }),
    );
    expect(pubkeys).toEqual([hex("a"), hex("b")]);
  });

  it("リポストは、もとの投稿を返す", () => {
    const { refs } = embedReferences(
      event({ kind: 6, tags: [["e", hex("3"), "wss://a.example"]] }),
    );
    expect(refs).toMatchObject([{ form: "id", id: hex("3") }]);
  });

  it("引用を大量に並べた投稿でも、取る数を抑える", () => {
    const { refs } = embedReferences(
      event({
        tags: Array.from({ length: 200 }, (_, i) => [
          "q",
          i.toString(16).padStart(64, "0"),
        ]),
      }),
    );
    expect(refs).toHaveLength(10);
  });
});
