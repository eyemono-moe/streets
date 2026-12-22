import { schnorr } from "@noble/curves/secp256k1.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vite-plus/test";
import { type NostrEvent, computeEventId } from "../../nostr/event";
import { ConnectionPool } from "../../read/connection-pool";
import { createFakeClock } from "../../read/fake-clock";
import { createPausableScheduler } from "../../read/pausable-scheduler";
import { PUBLISH_TIMEOUT_MS } from "../../read/relay-session";
import { FakeRelayConnection } from "../../relay/fake-relay-connection";
import {
  NIP46_RPC_TIMEOUT_MS,
  NIP46_SOCKET_PROBE_MS,
  checkSignerSockets,
  createNip46Client,
} from "./client";
import { conversationKey, decryptNip44, encryptNip44 } from "./nip44";
import { restoreNip46 } from "./session";

// iOS で裏へ回ると、ソケットは閉じた知らせも無く死に、タイマーも止まる。
// 戻ったときの流れを、時計と接続を差し替えて再現する。

const RELAY = "wss://signer.example/";
const CLIENT_SECRET = new Uint8Array(32).fill(1);
const REMOTE_SECRET = new Uint8Array(32).fill(2);
const REMOTE_PUBKEY = bytesToHex(schnorr.getPublicKey(REMOTE_SECRET));
const CLIENT_PUBKEY = bytesToHex(schnorr.getPublicKey(CLIENT_SECRET));
const KEY = conversationKey(REMOTE_SECRET, CLIENT_PUBKEY);

const signResponse = (content: string): NostrEvent => {
  const unsigned = {
    pubkey: REMOTE_PUBKEY,
    created_at: 1,
    kind: 24_133,
    tags: [["p", CLIENT_PUBKEY]],
    content,
  };
  const id = computeEventId(unsigned);
  return {
    ...unsigned,
    id,
    sig: bytesToHex(schnorr.sign(hexToBytes(id), REMOTE_SECRET)),
  };
};

/** 死んだ相手には閉じる握手が終わらず、送った物の結果が後から届く。 */
class SilentRelayConnection extends FakeRelayConnection {
  #rejects: ((error: Error) => void)[] = [];

  override publish(event: NostrEvent): Promise<void> {
    void super.publish(event);
    return new Promise((_, reject) => this.#rejects.push(reject));
  }

  finishClosing(): void {
    for (const reject of this.#rejects) reject(new Error("socket closed"));
  }
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

const setup = () => {
  const clock = createFakeClock();
  const connections: SilentRelayConnection[] = [];
  const pool = new ConnectionPool({
    connect: (url) => {
      const connection = new SilentRelayConnection(url);
      connections.push(connection);
      return connection;
    },
    scheduler: clock,
    random: () => 0.5,
  });
  const scheduler = createPausableScheduler(clock);
  const client = createNip46Client({
    pool,
    clientSecret: CLIENT_SECRET,
    remoteSignerPubkey: REMOTE_PUBKEY,
    relays: [RELAY],
    scheduler,
  });
  const signerSubscription = (connection: FakeRelayConnection) =>
    connection.subscriptions.findIndex(
      (sub) => !sub.closed && sub.filters[0]?.kinds?.[0] === 24_133,
    );
  return {
    clock,
    pool,
    scheduler,
    client,
    connections,
    goLive(connection: FakeRelayConnection) {
      connection.emitEose(signerSubscription(connection));
    },
    requestsOn(connection: FakeRelayConnection) {
      return connection.published.map(
        (event) =>
          JSON.parse(decryptNip44(event.content, KEY)) as {
            id: string;
            method: string;
          },
      );
    },
    respond(connection: FakeRelayConnection, id: string, result: string) {
      connection.emitEvent(
        signerSubscription(connection),
        signResponse(encryptNip44(JSON.stringify({ id, result }), KEY)),
      );
    },
    /** 裏へ回り、`ms` だけ置いてから戻る。ソケットには何も起きない（黙って死ぬ）。 */
    stayInBackground(ms: number) {
      scheduler.pause();
      clock.advance(ms);
      scheduler.resume();
      checkSignerSockets(pool);
    },
  };
};

describe("NIP-46 の依頼と、裏から戻ったとき", () => {
  it("黙って死んだソケットを張り直し、返事の来ていない依頼を新しいソケットへ 1 度だけ送り直す", async () => {
    const t = setup();
    const [first] = t.connections;
    if (!first) throw new Error("no connection");
    t.goLive(first);
    const signed = t.client.request("sign_event", ["{}"]);
    const [sent] = t.requestsOn(first);

    t.stayInBackground(5 * 60_000);
    t.clock.advance(NIP46_SOCKET_PROBE_MS);

    const second = t.connections[1];
    if (!second) throw new Error("did not reconnect");
    expect(first.closed).toBe(true);
    // 返事を受ける購読が届くまでは送らない（保存されない返事を取りこぼすため）。
    expect(t.requestsOn(second)).toEqual([]);
    t.goLive(second);
    expect(t.requestsOn(second)).toEqual([sent]);

    t.respond(second, sent?.id ?? "", "signed");
    await expect(signed).resolves.toBe("signed");
    expect(t.requestsOn(first)).toEqual([sent]);
  });

  it("ソケットが応えれば張り直さず、依頼も送り直さない", () => {
    const t = setup();
    const [first] = t.connections;
    if (!first) throw new Error("no connection");
    t.goLive(first);
    void t.client.request("sign_event", ["{}"]).catch(() => {});

    t.stayInBackground(5 * 60_000);
    const probe = first.subscriptions.length - 1;
    first.emitEose(probe);
    t.clock.advance(NIP46_SOCKET_PROBE_MS * 2);

    expect(t.connections).toHaveLength(1);
    expect(t.requestsOn(first)).toHaveLength(1);
  });

  it("裏にいた時間を、依頼を待つ時間に数えない", async () => {
    const t = setup();
    const [first] = t.connections;
    if (!first) throw new Error("no connection");
    t.goLive(first);
    let failed: unknown;
    const pending = t.client.request("get_public_key").catch((error) => {
      failed = error;
    });

    t.clock.advance(4_000);
    t.stayInBackground(10 * 60_000);
    first.emitEose(first.subscriptions.length - 1);
    await Promise.resolve();
    expect(failed).toBeUndefined();

    t.clock.advance(NIP46_RPC_TIMEOUT_MS - 4_000);
    await pending;
    expect(failed).toBeInstanceOf(Error);
  });

  it("見限ったソケットへの送信が後から失敗しても、送り直した依頼を失敗させない", async () => {
    const t = setup();
    const [first] = t.connections;
    if (!first) throw new Error("no connection");
    t.goLive(first);
    t.stayInBackground(5 * 60_000);
    // 確かめている間は、まだ死んだソケットへ送ってしまう。
    const signed = t.client.request("sign_event", ["{}"]);
    signed.catch(() => {});
    const [sent] = t.requestsOn(first);
    t.clock.advance(NIP46_SOCKET_PROBE_MS);
    const second = t.connections[1];
    if (!second) throw new Error("did not reconnect");
    t.goLive(second);

    first.finishClosing();
    await flush();

    t.respond(second, sent?.id ?? "", "signed");
    await expect(signed).resolves.toBe("signed");
  });

  it("送信の OK を待つ時間が裏で過ぎても、依頼を失敗させずに送り直す", async () => {
    const t = setup();
    const [first] = t.connections;
    if (!first) throw new Error("no connection");
    t.goLive(first);
    const signed = t.client.request("sign_event", ["{}"]);
    signed.catch(() => {});
    const [sent] = t.requestsOn(first);

    t.stayInBackground(PUBLISH_TIMEOUT_MS * 2);
    await flush();
    t.clock.advance(NIP46_SOCKET_PROBE_MS);
    const second = t.connections[1];
    if (!second) throw new Error("did not reconnect");
    t.goLive(second);

    t.respond(second, sent?.id ?? "", "signed");
    await expect(signed).resolves.toBe("signed");
  });

  it("復元は、前の失敗で延びた再接続の待ちを飛ばしてすぐ繋ぐ", async () => {
    const t = setup();
    for (let i = 0; i < 6; i++) {
      t.connections.at(-1)?.die();
      t.clock.advance(60_000);
    }
    t.connections.at(-1)?.die();
    t.client.close();
    const before = t.connections.length;

    const restored = restoreNip46({
      pool: t.pool,
      stored: {
        version: 3,
        clientSecret: bytesToHex(CLIENT_SECRET),
        remoteSignerPubkey: REMOTE_PUBKEY,
        userPubkey: REMOTE_PUBKEY,
        relays: [RELAY],
        permissions: "",
      },
      scheduler: t.scheduler,
    });
    restored.catch(() => {});

    expect(t.connections).toHaveLength(before + 1);
    t.pool.dispose();
  });
});
