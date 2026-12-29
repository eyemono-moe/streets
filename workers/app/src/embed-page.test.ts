import { encodeBech32 } from "@streets/core/nostr/nip19";
import { describe, expect, it, vi } from "vite-plus/test";
import { embedPage } from "./embed-page";

const ORIGIN = "https://streets.example";
const assets = () => ({
  fetch: vi.fn(async (input: RequestInfo | URL) => {
    const { pathname } = new URL(new Request(input).url);
    return new Response(pathname === "/embed" ? "埋め込み" : "アプリ", {
      headers: { "content-type": "text/html" },
    });
  }) as typeof fetch,
});

describe("embedPage", () => {
  it("投稿の URL には、アプリではなく埋め込みのページを返す", async () => {
    const note = encodeBech32("note", "a".repeat(64));
    const response = await embedPage(
      new Request(`${ORIGIN}/embed/${note}`),
      assets(),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("埋め込み");
  });

  it("投稿を指さない URL は 404 にして、同じページで伝える", async () => {
    const response = await embedPage(
      new Request(`${ORIGIN}/embed/nevent1broken`),
      assets(),
    );
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("text/html");
    expect(await response.text()).toBe("埋め込み");
  });
});
