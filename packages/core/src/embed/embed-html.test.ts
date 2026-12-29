import { describe, expect, it } from "vite-plus/test";
import type { NostrEvent } from "../nostr/event";
import { encodeBech32 } from "../nostr/nip19";
import { embedHtml } from "./embed-html";

const hex = (char: string) => char.repeat(64);
const htmlOf = (fields: Partial<NostrEvent>, authorName = "あいもの") =>
  embedHtml({
    event: {
      id: hex("1"),
      pubkey: hex("a"),
      created_at: 100,
      kind: 1,
      tags: [],
      content: "",
      sig: "f".repeat(128),
      ...fields,
    },
    entity: "nevent1abc",
    origin: "https://streets.example",
    authorName,
    date: "2026/12/29",
    nameOf: (pubkey) => (pubkey === hex("b") ? "ほかのひと" : "?"),
  });

describe("embedHtml", () => {
  it("本文・名前・投稿へのリンクと、カードに置き換えるスクリプトを並べる", () => {
    expect(htmlOf({ content: "おはよう" })).toBe(
      '<blockquote class="streets-embed" data-streets-entity="nevent1abc"><p>おはよう</p>&mdash; あいもの <a href="https://streets.example/nevent1abc">2026/12/29</a></blockquote>\n' +
        '<script async src="https://streets.example/embed.js"></script>',
    );
  });

  it("本文と名前に書かれた HTML を、貼った先で働かせない", () => {
    const html = htmlOf(
      { content: `<img src=x onerror="alert(1)">&amp;` },
      "<script>alert(2)</script>",
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("&amp;amp;");
  });

  it("改行と空行があっても引用文は 1 行にする（Markdown の中で切れない）", () => {
    const html = htmlOf({ content: "一\n\n二\r\n三" });
    expect(html).toContain("<p>一<br><br>二<br>三</p>");
    expect(html.split("\n")).toHaveLength(2);
  });

  it("人への言及は名前にし、引用した投稿の文字列は落とす", () => {
    const html = htmlOf({
      content: `nostr:${encodeBech32("npub", hex("b"))} さん nostr:${encodeBech32("note", hex("2"))}`,
    });
    expect(html).toContain("<p>@ほかのひと さん</p>");
  });

  // NIP-36: "`content-warning` tag enables users to specify if the event's content
  // needs to be approved by readers to be shown."
  // NIP-70: "When the "-" tag is present, that means the event is "protected"."
  it.each([
    ["閲覧注意", [["content-warning", "ネタバレ"]]],
    ["作者しか出せない投稿", [["-"]]],
  ])("%s は本文を入れない", (_, tags) => {
    const html = htmlOf({ content: "見せない本文", tags });
    expect(html).not.toContain("見せない本文");
    expect(html).not.toContain("ネタバレ");
    expect(html).toContain("https://streets.example/nevent1abc");
  });

  it("本文が人の読む文でない kind は、中身を入れない", () => {
    expect(htmlOf({ kind: 40, content: '{"name":"雑談"}' })).not.toContain(
      "<p>",
    );
  });

  it("記事は題名だけを入れる", () => {
    const html = htmlOf({
      kind: 30023,
      content: "# 長い本文",
      tags: [["title", "記事の題名"]],
    });
    expect(html).toContain("<p>記事の題名</p>");
    expect(html).not.toContain("長い本文");
  });

  it("長い本文は、絵文字を割らずに途中で切る", () => {
    const html = htmlOf({ content: "👨‍👩‍👧".repeat(600) });
    expect(html).toContain(`<p>${"👨‍👩‍👧".repeat(500)}…</p>`);
  });
});
