import { describe, expect, it, vi } from "vite-plus/test";
import {
  type Nip46Method,
  Nip46RpcError,
  Nip46SignerRefusedError,
} from "./client";
import { resumeSession } from "./session";
import type { StoredNip46SessionV3 } from "./session-storage";

const STORED: StoredNip46SessionV3 = {
  version: 3,
  permissions: "sign_event:1,nip44_encrypt",
  clientSecret: "1".repeat(64),
  remoteSignerPubkey: "2".repeat(64),
  userPubkey: "3".repeat(64),
  relays: ["wss://relay.example/"],
};

/** 依頼ごとの答えを決めた署名器。投げたものは失敗として返す。 */
const signer = (answers: Partial<Record<Nip46Method, string | Error>>) => {
  const request = vi.fn(async (method: Nip46Method, _params?: string[]) => {
    const answer = answers[method];
    if (answer === undefined) throw new Error(`unexpected ${method}`);
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { request };
};

describe("resumeSession", () => {
  it("覚えている署名器には connect を送らない", async () => {
    const client = signer({ ping: "pong", get_public_key: STORED.userPubkey });
    await expect(resumeSession(client, STORED)).resolves.toBe(
      STORED.userPubkey,
    );
    expect(client.request.mock.calls.map(([method]) => method)).toEqual([
      "ping",
      "get_public_key",
    ]);
  });

  it("ping を断った署名器には、接続したときの権限で繋ぎ直す", async () => {
    const client = signer({
      ping: new Nip46SignerRefusedError("client not connected"),
      connect: "ack",
      get_public_key: STORED.userPubkey,
    });
    await expect(resumeSession(client, STORED)).resolves.toBe(
      STORED.userPubkey,
    );
    expect(client.request).toHaveBeenCalledWith("connect", [
      STORED.remoteSignerPubkey,
      "",
      STORED.permissions,
    ]);
  });

  it("ping に答えない署名器へは繋ぎ直さずに失敗する", async () => {
    const client = signer({
      ping: new Nip46RpcError("remote signer response timed out"),
    });
    await expect(resumeSession(client, STORED)).rejects.toBeInstanceOf(
      Nip46RpcError,
    );
    expect(client.request).toHaveBeenCalledTimes(1);
  });

  it("繋ぎ直しも断られたら失敗する", async () => {
    const client = signer({
      ping: new Nip46SignerRefusedError("client not connected"),
      connect: new Nip46SignerRefusedError("invalid secret"),
    });
    await expect(resumeSession(client, STORED)).rejects.toBeInstanceOf(
      Nip46SignerRefusedError,
    );
  });

  it("別の人に替わっていたら失敗する", async () => {
    const client = signer({ ping: "pong", get_public_key: "4".repeat(64) });
    await expect(resumeSession(client, STORED)).rejects.toThrow(
      "remote signer user changed",
    );
  });
});
