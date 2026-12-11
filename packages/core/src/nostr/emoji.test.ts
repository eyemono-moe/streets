import { describe, expect, it } from "vite-plus/test";
import { emojiTag, parseEmojiTag } from "./emoji";

// NIP-30 の kind 1 の例。
const NIP30_KIND1_TAGS = [
  [
    "emoji",
    "ablobcatrainbow",
    "https://gleasonator.com/emoji/blobcat/ablobcatrainbow.png",
    "30030:79c2cae114ea28a981e7559b4fe7854a473521a8d22a66bbab9fa248eb820ff6:blobcats",
  ],
  ["emoji", "disputed", "https://gleasonator.com/emoji/Fun/disputed.png"],
  [
    "emoji",
    "gleasonator",
    "https://gleasonator.com/emoji/Gleasonator/gleasonator.png",
  ],
];

describe("parseEmojiTag", () => {
  it("NIP-30 の例を読む。4 つ目があればセットとして読む", () => {
    // NIP-30: ["emoji", <shortcode>, <image-url>, <emoji-set-address>]
    // "`<emoji-set-address>` is an optional address pointer (`kind:pubkey:d-tag`) to the
    // kind 30030 emoji set (NIP-51) the emoji belongs to."
    expect(NIP30_KIND1_TAGS.map(parseEmojiTag)).toEqual([
      {
        shortcode: "ablobcatrainbow",
        url: "https://gleasonator.com/emoji/blobcat/ablobcatrainbow.png",
        set: {
          pubkey:
            "79c2cae114ea28a981e7559b4fe7854a473521a8d22a66bbab9fa248eb820ff6",
          identifier: "blobcats",
        },
      },
      {
        shortcode: "disputed",
        url: "https://gleasonator.com/emoji/Fun/disputed.png",
      },
      {
        shortcode: "gleasonator",
        url: "https://gleasonator.com/emoji/Gleasonator/gleasonator.png",
      },
    ]);
  });

  it("4 つ目が絵文字セットの住所として読めなくても、絵文字は読む", () => {
    // 捕まえる変異: 4 つ目が壊れていたら絵文字ごと捨てる —— 省けるものが壊れているだけで本文の絵文字が消える
    expect(
      parseEmojiTag(["emoji", "neko", "https://e.example/neko.png", "1:x:y"]),
    ).toStrictEqual({ shortcode: "neko", url: "https://e.example/neko.png" });
  });

  it("名前か URL が無いものは読まない", () => {
    expect(parseEmojiTag(["emoji", "neko"])).toBeUndefined();
    expect(parseEmojiTag(["emoji", "", "https://e.example/neko.png"])).toBe(
      undefined,
    );
  });
});

describe("emojiTag", () => {
  it("NIP-30 の例と同じ形に書く", () => {
    // 捕まえる変異: セットが分からないときに 4 つ目へ空文字を置く —— 例の `disputed` は 3 要素
    expect(
      NIP30_KIND1_TAGS.map((tag) => {
        const emoji = parseEmojiTag(tag);
        return emoji && emojiTag(emoji);
      }),
    ).toEqual(NIP30_KIND1_TAGS);
  });
});
