import { secp256k1 } from "@noble/curves/secp256k1.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import type { ConnectionPool } from "../../read/connection-pool";
import type { Scheduler } from "../../read/scheduler";
import { normalizeRelayUrl } from "../../relay/relay-url";
import type { Signer } from "../signer";
import { type BunkerConnection, MAX_NIP46_RELAYS } from "./bunker-uri";
import {
  NIP46_OPTIONAL_RPC_TIMEOUT_MS,
  type Nip46Client,
  type Nip46ClientHooks,
  Nip46SignerRefusedError,
  createNip46Client,
} from "./client";
import { createNip46Signer } from "./nip46-signer";
import {
  NIP46_REQUIRED_PERMISSIONS,
  type StoredNip46SessionV3,
} from "./session-storage";

const HEX64 = /^[0-9a-f]{64}$/;

export type Nip46Session = {
  client: Nip46Client;
  signer: Signer;
  userPubkey: string;
  stored: StoredNip46SessionV3;
};

const parseRelaySwitch = (result: string): string[] | undefined => {
  try {
    const value: unknown = JSON.parse(result);
    if (!Array.isArray(value) || value.length === 0) return undefined;
    const normalized = value.map((item) =>
      typeof item === "string" ? normalizeRelayUrl(item) : undefined,
    );
    if (
      normalized.some((relay) => relay === undefined) ||
      new Set(normalized).size !== normalized.length ||
      normalized.length > MAX_NIP46_RELAYS
    ) {
      return undefined;
    }
    return normalized as string[];
  } catch {
    return undefined;
  }
};

export const finishSession = async (
  client: Nip46Client,
  clientSecret: Uint8Array,
  remoteSignerPubkey: string,
  fallbackRelays: readonly string[],
): Promise<Nip46Session> => {
  const userPubkey = await client.request("get_public_key");
  if (!HEX64.test(userPubkey)) throw new Error("invalid user public key");

  let relays = [...fallbackRelays];
  try {
    const switched = parseRelaySwitch(
      await client.request("switch_relays", [], {
        timeoutMs: NIP46_OPTIONAL_RPC_TIMEOUT_MS,
      }),
    );
    if (switched && client.switchRelays(switched)) relays = switched;
  } catch {
    // connect 自体は成立済み。切替だけの失敗では初期 relay を維持する。
  }
  const stored: StoredNip46SessionV3 = {
    version: 3,
    permissions: NIP46_REQUIRED_PERMISSIONS,
    clientSecret: bytesToHex(clientSecret),
    remoteSignerPubkey,
    userPubkey,
    relays,
  };
  return {
    client,
    signer: createNip46Signer(client, userPubkey, stored.permissions),
    userPubkey,
    stored,
  };
};

export const connectNip46 = async (options: {
  pool: ConnectionPool;
  bunker: BunkerConnection;
  hooks?: Nip46ClientHooks;
  metadataUrl: string;
  scheduler?: Scheduler;
}): Promise<Nip46Session> => {
  const clientSecret = secp256k1.utils.randomSecretKey();
  const client = createNip46Client({
    pool: options.pool,
    clientSecret,
    remoteSignerPubkey: options.bunker.remoteSignerPubkey,
    relays: options.bunker.relays,
    hooks: options.hooks,
    scheduler: options.scheduler,
  });
  try {
    await client.request("connect", [
      options.bunker.remoteSignerPubkey,
      options.bunker.secret ?? "",
      NIP46_REQUIRED_PERMISSIONS,
      JSON.stringify({ name: "streets", url: options.metadataUrl }),
    ]);
    const session = await finishSession(
      client,
      clientSecret,
      options.bunker.remoteSignerPubkey,
      options.bunker.relays,
    );
    return session;
  } catch (error) {
    client.close();
    throw error;
  }
};

/**
 * 保存したセッションの署名器が、まだ繋がっていて同じ人のままかを確かめる。
 * 返すのはユーザーの公開鍵。
 */
export const resumeSession = async (
  client: Pick<Nip46Client, "request">,
  stored: StoredNip46SessionV3,
): Promise<string> => {
  try {
    if ((await client.request("ping")) !== "pong") {
      throw new Error("remote signer did not answer ping");
    }
  } catch (error) {
    if (!(error instanceof Nip46SignerRefusedError)) throw error;
    // 再起動して接続を忘れた署名器は ping を断る。connect は人に承認を
    // 求め直しうるので、毎回は送らず、断られたときだけ繋ぎ直す。
    await client.request("connect", [
      stored.remoteSignerPubkey,
      "",
      stored.permissions,
    ]);
  }
  const userPubkey = await client.request("get_public_key");
  if (userPubkey !== stored.userPubkey) {
    throw new Error("remote signer user changed");
  }
  return userPubkey;
};

export const restoreNip46 = async (options: {
  pool: ConnectionPool;
  stored: StoredNip46SessionV3;
  hooks?: Nip46ClientHooks;
  scheduler?: Scheduler;
}): Promise<Nip46Session> => {
  const clientSecret = hexToBytes(options.stored.clientSecret);
  // 再接続の待ちは最大 60 秒まで延び、ping を待つ 10 秒より長い。残すと、リレーが
  // 直っていても一度も繋がないまま時間切れになる。
  options.pool.forgetFailures(options.stored.relays);
  const client = createNip46Client({
    pool: options.pool,
    clientSecret,
    remoteSignerPubkey: options.stored.remoteSignerPubkey,
    relays: options.stored.relays,
    hooks: options.hooks,
    scheduler: options.scheduler,
  });
  try {
    const userPubkey = await resumeSession(client, options.stored);
    return {
      client,
      signer: createNip46Signer(client, userPubkey, options.stored.permissions),
      userPubkey,
      stored: options.stored,
    };
  } catch (error) {
    client.close();
    throw error;
  }
};
