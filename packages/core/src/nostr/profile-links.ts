import { encodeBech32, encodeNprofile } from "./nip19";

export const PROFILE_LINK_FORMATS = [
  "streets",
  "njump",
  "npub",
  "nprofile",
] as const;

export type ProfileLinkFormat = (typeof PROFILE_LINK_FORMATS)[number];

/** nprofile に添えるリレーの数。多いと QR が細かくなって読みにくい。 */
export const PROFILE_LINK_RELAYS = 2;

/**
 * 人を指すリンクを、形式ごとに作る。QR に描く値と、コピーする値は同じにする。
 * - streets：Streets でその人のカラムを開く
 * - njump：Nostr のアプリを持っていない人もブラウザで読める
 * - npub・nprofile：Nostr のアプリに貼る。nprofile は、その人のリレーを添える
 */
export const profileLinks = (input: {
  pubkey: string;
  /** その人の書き込みリレー。先頭から `PROFILE_LINK_RELAYS` 本を添える。 */
  writeRelays: readonly string[];
  /** Streets の置き場所（`location.origin`）。 */
  origin: string;
}): Record<ProfileLinkFormat, string> | undefined => {
  const nprofile = encodeNprofile({
    pubkey: input.pubkey,
    relays: input.writeRelays.slice(0, PROFILE_LINK_RELAYS),
  });
  if (nprofile === undefined) return undefined;
  const npub = encodeBech32("npub", input.pubkey);
  return {
    streets: new URL(`/${npub}`, input.origin).href,
    njump: `https://njump.me/${npub}`,
    npub,
    nprofile,
  };
};
