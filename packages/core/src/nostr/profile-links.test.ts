import { describe, expect, it } from "vite-plus/test";
import { decodeNip19, encodeBech32 } from "./nip19";
import { profileLinks } from "./profile-links";

const PUBKEY = "a".repeat(64);
const NPUB = encodeBech32("npub", PUBKEY);

describe("profileLinks", () => {
  it("Streets と njump は npub で開く URL にする", () => {
    const links = profileLinks({
      pubkey: PUBKEY,
      writeRelays: [],
      origin: "https://streets.example",
    });
    expect(links?.streets).toBe(`https://streets.example/${NPUB}`);
    expect(links?.njump).toBe(`https://njump.me/${NPUB}`);
    expect(links?.npub).toBe(NPUB);
  });

  it("nprofile には書き込みリレーを先頭から 2 本だけ添える", () => {
    const links = profileLinks({
      pubkey: PUBKEY,
      writeRelays: ["wss://a.example/", "wss://b.example/", "wss://c.example/"],
      origin: "https://streets.example",
    });
    expect(decodeNip19(links?.nprofile ?? "")).toEqual({
      kind: "nprofile",
      pubkey: PUBKEY,
      relays: ["wss://a.example/", "wss://b.example/"],
    });
  });

  it("公開鍵の形でなければ作らない", () => {
    expect(
      profileLinks({
        pubkey: "xyz",
        writeRelays: [],
        origin: "https://s.example",
      }),
    ).toBeUndefined();
  });
});
