import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildWsseHeaders } from "../../src/fotolife/wsse.js";

const NONCE = Uint8Array.from({ length: 20 }, (_, index) => index + 1);
const CREATED = "2026-08-24T00:00:00Z";

const basic = (userAndKey: string) => `Basic ${btoa(userAndKey)}`;
const credentialsFor = (authHeader: string) => ({ authHeader, hatenaId: "example_user" });

const digestOf = (apiKey: string) =>
  createHash("sha1")
    .update(Buffer.concat([Buffer.from(NONCE), Buffer.from(CREATED + apiKey, "utf8")]))
    .digest("base64");

describe("buildWsseHeaders", () => {
  it("Nonce + Created + APIキーのSHA-1でX-WSSEを生成する", async () => {
    const headers = await buildWsseHeaders(credentialsFor(basic("example_user:api:key")), {
      nonce: NONCE,
      created: CREATED,
    });

    expect(headers).toEqual({
      Authorization: 'WSSE profile="UsernameToken"',
      "X-WSSE":
        'UsernameToken Username="example_user", ' +
        `PasswordDigest="${digestOf("api:key")}", ` +
        `Nonce="${Buffer.from(NONCE).toString("base64")}", ` +
        `Created="${CREATED}"`,
    });
  });

  it("Basic のスキーム名は大文字小文字を区別せず、前後の空白を許す", async () => {
    const headers = await buildWsseHeaders(
      credentialsFor(`  bAsIc   ${btoa("example_user:secret")}  `),
      { nonce: NONCE, created: CREATED },
    );

    expect(headers["X-WSSE"]).toContain(`PasswordDigest="${digestOf("secret")}"`);
  });

  it("nonce と created を省くと、毎回新しい nonce と秒精度の時刻で生成する", async () => {
    const credentials = credentialsFor(basic("example_user:secret"));

    const first = await buildWsseHeaders(credentials);
    const second = await buildWsseHeaders(credentials);

    expect(first["X-WSSE"]).toMatch(
      /^UsernameToken Username="example_user", PasswordDigest="[A-Za-z0-9+/]{27}=", Nonce="[A-Za-z0-9+/]{27}=", Created="\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z"$/,
    );
    expect(first["X-WSSE"]).not.toEqual(second["X-WSSE"]);
  });

  describe("rejected Authorization headers", () => {
    it("not a Basic header", async () => {
      await expect(buildWsseHeaders(credentialsFor("Bearer token"))).rejects.toThrow(
        "Basic Authorization header is required for Fotolife",
      );
    });

    it("an empty credential after Basic", async () => {
      await expect(buildWsseHeaders(credentialsFor("Basic "))).rejects.toThrow(
        "Basic Authorization header is required for Fotolife",
      );
    });

    it("invalid base64", async () => {
      await expect(buildWsseHeaders(credentialsFor("Basic ***"))).rejects.toThrow(
        "Basic Authorization header has invalid base64",
      );
    });

    it("no colon between the user and the key", async () => {
      await expect(buildWsseHeaders(credentialsFor(basic("example_user")))).rejects.toThrow(
        "Basic Authorization payload must contain an API key",
      );
    });

    it("a colon at the very start", async () => {
      await expect(buildWsseHeaders(credentialsFor(basic(":secret")))).rejects.toThrow(
        "Basic Authorization payload must contain an API key",
      );
    });

    it("an empty API key after the colon", async () => {
      await expect(buildWsseHeaders(credentialsFor(basic("example_user:")))).rejects.toThrow(
        "Basic Authorization payload must contain an API key",
      );
    });
  });
});
